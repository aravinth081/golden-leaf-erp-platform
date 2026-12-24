// ──────────────────────────────────────────────────
// Golden Leaf Finance — Staff Profile Management Page
// Admin-Exclusive Provisioning Console for 4 Institutional Staff Roles
// (HR, Branch Manager, Credit Manager, Customer Relationship Officer)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserPlus,
  ShieldCheck,
  Search,
  Filter,
  Key,
  Copy,
  Check,
  Eye,
  EyeOff,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  Building2,
  KeyRound,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ShieldAlert,
  X,
  FileText,
  UserCheck,
  Home,
  Users,
  Briefcase,
  IndianRupee,
  FileCheck,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import {
  createStaffProfile,
  getStaffProfiles,
  fetchStaffUsersFromSupabase,
  updateStaffProfile,
  updateStaffStatus,
  resetStaffPassword,
  deleteStaffProfile,
  generateStrongPassword,
  validatePasswordComplexity,
  validateUsername,
  validateMobile,
  validateEmail,
  checkUniqueness,
  getStaffAuditLogs,
} from '../../services/staffService';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import type {
  StaffProfile,
  StaffProfileCreateDTO,
  StaffProfileUpdateDTO,
  StaffRole,
  StaffStatus,
  StaffAuditLogEntry,
} from '../../types/staff.types';
import { STAFF_ROLE_META } from '../../types/staff.types';

const ROLE_TABLE_PILL: Record<StaffRole, { label: string; className: string }> = {
  ADMIN: {
    label: 'Super Admin',
    className: 'bg-[#0B1F3A] text-[#D4AF37] border-[#D4AF37]/40',
  },
  HR: {
    label: 'HR & Payroll',
    className: 'bg-[#FAF8F3] text-[#7A5A0B] border-[#E6D5A7]',
  },
  BRANCH_MANAGER: {
    label: 'Branch Manager',
    className: 'bg-blue-50 text-blue-700 border-blue-200/90',
  },
  CREDIT_MANAGER: {
    label: 'Credit Manager',
    className: 'bg-purple-50 text-purple-700 border-purple-200/90',
  },
  CRO: {
    label: 'CRO',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
  },
};

export const StaffProfileManagementPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();

  const isUserAdmin = currentUser?.customClaims?.role === 'admin';

  // State
  const [profiles, setProfiles] = useState<StaffProfile[]>([]);
  const [totalProfiles, setTotalProfiles] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StaffStatus>('all');
  const [isLoading, setIsLoading] = useState(false);

  // Available branches
  const [branches, setBranches] = useState<DetailedBranch[]>([]);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showCredentialsModal, setShowCredentialsModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);

  // Selected item for action
  const [selectedProfile, setSelectedProfile] = useState<StaffProfile | null>(null);

  // One-time Plain Password Reveal
  const [revealedCredentials, setRevealedCredentials] = useState<{
    profile: StaffProfile;
    plainPassword: string;
    actionType: 'CREATED' | 'RESET';
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [showRevealedPassword, setShowRevealedPassword] = useState(false);

  // Create Form State
  const initialCreateForm: StaffProfileCreateDTO = {
    fullName: '',
    employeeId: '',
    email: '',
    mobile: '',
    role: 'CRO',
    branchId: '',
    username: '',
    password: '',
    confirmPassword: '',
    status: 'active',
    mustChangePassword: true,
  };
  const [createForm, setCreateForm] = useState<StaffProfileCreateDTO>(initialCreateForm);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Edit Form State
  const [editForm, setEditForm] = useState<StaffProfileUpdateDTO>({
    fullName: '',
    email: '',
    mobile: '',
    role: 'CRO',
    branchId: '',
  });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  // Reset Password Form State
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetConfirmVal, setResetConfirmVal] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState('');

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<StaffAuditLogEntry[]>([]);

  // Load branches and sync cloud staff profiles
  useEffect(() => {
    const list = getStoredBranches();
    setBranches(list);
    if (list.length > 0 && !createForm.branchId) {
      setCreateForm((prev) => ({ ...prev, branchId: list[0].id }));
    }
    fetchStaffUsersFromSupabase().then(() => {
      loadProfiles();
    });
  }, []);

  // Fetch Profiles
  const loadProfiles = () => {
    if (!currentUser || !isUserAdmin) return;
    setIsLoading(true);
    try {
      const res = getStaffProfiles(
        {
          search: searchQuery,
          role: roleFilter,
          status: statusFilter,
          page: currentPage,
          pageSize: 8,
        },
        currentUser
      );
      setProfiles(res.profiles);
      setTotalProfiles(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Error Loading Staff',
        message: err.message || 'Could not retrieve staff profiles.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, [searchQuery, roleFilter, statusFilter, currentPage, currentUser]);

  // Dismiss open modals cleanly on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!isSubmittingCreate) setShowCreateModal(false);
      setShowEditModal(false);
      setShowResetModal(false);
      setShowDeleteModal(false);
      setShowCredentialsModal(false);
      setShowAuditModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmittingCreate]);

  // Real-time Validation for Create Form
  const validateCreateField = (field: keyof StaffProfileCreateDTO, value: string) => {
    const errors = { ...createErrors };

    switch (field) {
      case 'fullName':
        if (!value.trim()) errors.fullName = 'Full Name is required.';
        else if (value.trim().length < 2) errors.fullName = 'Minimum 2 characters.';
        else delete errors.fullName;
        break;

      case 'employeeId':
        if (!value.trim()) errors.employeeId = 'Employee ID is required (e.g. EMP-101).';
        else {
          const u = checkUniqueness({ employeeId: value });
          if (!u.isUnique) errors.employeeId = u.message || 'Employee ID already taken.';
          else delete errors.employeeId;
        }
        break;

      case 'email': {
        const emailCheck = validateEmail(value);
        if (!emailCheck.valid) errors.email = emailCheck.message || 'Invalid email.';
        else {
          const u = checkUniqueness({ email: value });
          if (!u.isUnique) errors.email = u.message || 'Email already exists.';
          else delete errors.email;
        }
        break;
      }

      case 'mobile': {
        const mobCheck = validateMobile(value);
        if (!mobCheck.valid) errors.mobile = mobCheck.message || 'Must be 10 digits.';
        else delete errors.mobile;
        break;
      }

      case 'username': {
        const userCheck = validateUsername(value);
        if (!userCheck.valid) errors.username = userCheck.message || 'Invalid username.';
        else {
          const u = checkUniqueness({ username: value });
          if (!u.isUnique) errors.username = u.message || 'Username already taken.';
          else delete errors.username;
        }
        break;
      }

      case 'password': {
        const pCheck = validatePasswordComplexity(value);
        if (!pCheck.valid) errors.password = pCheck.message || 'Password does not meet complexity.';
        else delete errors.password;
        break;
      }

      case 'confirmPassword':
        if (value !== createForm.password) errors.confirmPassword = 'Passwords do not match.';
        else delete errors.confirmPassword;
        break;

      case 'branchId':
        if (createForm.role !== 'HR' && !value) errors.branchId = 'Branch assignment is required.';
        else delete errors.branchId;
        break;
    }

    setCreateErrors(errors);
  };

  // Generate strong password in create form
  const handleGenerateCreatePassword = () => {
    const strong = generateStrongPassword();
    setCreateForm((prev) => ({
      ...prev,
      password: strong,
      confirmPassword: strong,
    }));
    setShowCreatePassword(true);
    setCreateErrors((prev) => {
      const e = { ...prev };
      delete e.password;
      delete e.confirmPassword;
      return e;
    });
    addToast({
      type: 'info',
      title: 'Strong Password Generated',
      message: 'Generated institutional password meeting all security rules.',
    });
  };

  // Submit Create Profile
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    // Full validation sweep
    const errors: Record<string, string> = {};
    if (!createForm.fullName.trim()) errors.fullName = 'Full Name is required.';
    if (!createForm.employeeId.trim()) errors.employeeId = 'Employee ID is required.';
    const emailV = validateEmail(createForm.email);
    if (!emailV.valid) errors.email = emailV.message || 'Invalid email.';
    const mobV = validateMobile(createForm.mobile);
    if (!mobV.valid) errors.mobile = mobV.message || 'Invalid mobile.';
    const userV = validateUsername(createForm.username);
    if (!userV.valid) errors.username = userV.message || 'Invalid username.';
    const pwdV = validatePasswordComplexity(createForm.password);
    if (!pwdV.valid) errors.password = pwdV.message || 'Invalid password.';
    if (createForm.password !== createForm.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
    if (createForm.role !== 'HR' && !createForm.branchId) errors.branchId = 'Branch is required.';

    if (Object.keys(errors).length > 0) {
      setCreateErrors(errors);
      addToast({
        type: 'error',
        title: 'Validation Incomplete',
        message: 'Please resolve highlighted errors before submitting.',
      });
      return;
    }

    setIsSubmittingCreate(true);
    try {
      const result = await createStaffProfile(createForm, currentUser);
      setShowCreateModal(false);
      setCreateForm(initialCreateForm);
      setCreateErrors({});
      loadProfiles();
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'staff_profile_page' } }));

      // Trigger One-time Credentials Modal
      setRevealedCredentials({
        profile: result.profile,
        plainPassword: result.plainPassword,
        actionType: 'CREATED',
      });
      setShowRevealedPassword(true);
      setShowCredentialsModal(true);

      addToast({
        type: 'success',
        title: 'Staff Profile Provisioned',
        message: `Login profile for @${result.profile.username} successfully created!`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Creation Failed',
        message: err.message || 'Unable to create staff profile.',
      });
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (profile: StaffProfile) => {
    setSelectedProfile(profile);
    setEditForm({
      fullName: profile.fullName,
      email: profile.email,
      mobile: profile.mobile,
      role: profile.role,
      branchId: profile.branchId || '',
    });
    setEditErrors({});
    setShowEditModal(true);
  };

  // Submit Edit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedProfile) return;

    try {
      await updateStaffProfile(selectedProfile.id, editForm, currentUser);
      setShowEditModal(false);
      setSelectedProfile(null);
      loadProfiles();
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'staff_profile_page' } }));
      addToast({
        type: 'success',
        title: 'Profile Updated',
        message: `Staff details for @${selectedProfile.username} updated.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Could not update profile.',
      });
    }
  };

  // Toggle Status
  const handleToggleStatus = async (profile: StaffProfile) => {
    if (!currentUser) return;
    const nextStatus: StaffStatus = profile.status === 'active' ? 'inactive' : 'active';
    try {
      await updateStaffStatus(profile.id, nextStatus, currentUser);
      loadProfiles();
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'staff_profile_page' } }));
      addToast({
        type: 'success',
        title: nextStatus === 'active' ? 'Account Activated' : 'Account Deactivated',
        message: `@${profile.username} is now ${nextStatus.toUpperCase()}. ${
          nextStatus === 'inactive' ? 'Login is blocked.' : 'Staff can now log in.'
        }`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Failed',
        message: err.message || 'Could not change status.',
      });
    }
  };

  // Open Reset Password Modal
  const handleOpenReset = (profile: StaffProfile) => {
    setSelectedProfile(profile);
    const generated = generateStrongPassword();
    setResetPasswordVal(generated);
    setResetConfirmVal(generated);
    setResetError('');
    setShowResetPassword(true);
    setShowResetModal(true);
  };

  // Submit Password Reset
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedProfile) return;

    const v = validatePasswordComplexity(resetPasswordVal);
    if (!v.valid) {
      setResetError(v.message || 'Invalid password.');
      return;
    }
    if (resetPasswordVal !== resetConfirmVal) {
      setResetError('Passwords do not match.');
      return;
    }

    try {
      const result = await resetStaffPassword(selectedProfile.id, resetPasswordVal, currentUser);
      setShowResetModal(false);

      // Trigger One-time Credentials Modal
      setRevealedCredentials({
        profile: result.profile,
        plainPassword: result.plainPassword,
        actionType: 'RESET',
      });
      setShowRevealedPassword(true);
      setShowCredentialsModal(true);

      addToast({
        type: 'success',
        title: 'Password Reset Successful',
        message: `New credentials generated for @${selectedProfile.username}.`,
      });
    } catch (err: any) {
      setResetError(err.message || 'Failed to reset password.');
    }
  };

  // Soft Delete
  const handleConfirmDelete = async () => {
    if (!currentUser || !selectedProfile) return;
    const deletedUsername = selectedProfile.username;
    try {
      await deleteStaffProfile(selectedProfile.id, currentUser);
      setShowDeleteModal(false);
      setSelectedProfile(null);
      loadProfiles();
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'staff_profile_page' } }));
      addToast({
        type: 'success',
        title: 'Profile Deleted',
        message: `@${deletedUsername} has been soft-deleted and removed from the active roster.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err.message || 'Could not delete staff profile.',
      });
    }
  };

  // View Audit Logs
  const handleOpenAuditLogs = () => {
    if (!currentUser) return;
    try {
      const logs = getStaffAuditLogs(currentUser);
      setAuditLogs(logs);
      setShowAuditModal(true);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Audit Access Denied',
        message: err.message || 'Could not retrieve audit trail.',
      });
    }
  };

  // Copy Credentials Memo to Clipboard
  const handleCopyAllCredentials = () => {
    if (!revealedCredentials) return;
    const memo = `=========================================
GOLDEN LEAF FINANCE — STAFF LOGIN CREDENTIALS
=========================================
Staff Name   : ${revealedCredentials.profile.fullName}
Employee ID  : ${revealedCredentials.profile.employeeId}
Role         : ${STAFF_ROLE_META[revealedCredentials.profile.role].label}
Branch       : ${revealedCredentials.profile.branchName || 'Corporate HQ'}
Username     : ${revealedCredentials.profile.username}
Password     : ${revealedCredentials.plainPassword}
Access Portal: http://localhost:3000/
=========================================`;

    navigator.clipboard.writeText(memo);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
    addToast({
      type: 'success',
      title: 'Credentials Copied',
      message: 'Full credential memo copied to clipboard ready to share with staff.',
    });
  };

  // Stats Breakdown
  const stats = useMemo(() => {
    const hr = profiles.filter((p) => p.role === 'HR').length;
    const bm = profiles.filter((p) => p.role === 'BRANCH_MANAGER').length;
    const cm = profiles.filter((p) => p.role === 'CREDIT_MANAGER').length;
    const cro = profiles.filter((p) => p.role === 'CRO').length;
    const active = profiles.filter((p) => p.status === 'active').length;
    return { hr, bm, cm, cro, active };
  }, [profiles]);

  // Access check guard
  if (!isUserAdmin) {
    return (
      <div className="p-8 text-center flex flex-col items-center justify-center min-h-[60vh]">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-4">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-1">403 Forbidden: Admin Access Required</h2>
        <p className="text-sm text-slate-500 max-w-md">
          Staff Profile Management is strictly restricted to Super Administrators. Non-admin roles cannot create,
          manage, or view staff login profiles.
        </p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-3 sm:p-5 lg:p-6 flex flex-col gap-5 max-w-full font-sans text-slate-900 pb-16"
    >
      {/* ── Executive Breadcrumb & Header ── */}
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
            Staff Profile Management
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Staff Profile Management
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
                Admin Provisioning Console &bull; Create and manage institutional login credentials for staff roles
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handleOpenAuditLogs}
              className="h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold border border-slate-200/90 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              title="View immutable provisioning audit log"
            >
              <FileText size={15} className="text-[#9A7209]" />
              <span>Audit Trail</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateForm(initialCreateForm);
                setCreateErrors({});
                if (branches.length > 0) {
                  setCreateForm((p) => ({ ...p, branchId: branches[0].id }));
                }
                setShowCreateModal(true);
              }}
              className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all active:scale-95"
            >
              <UserPlus size={15} strokeWidth={2.25} />
              <span>Create Staff Profile</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Uniform 5-Card Institutional KPI Strip ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Total Staff
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <Users size={15} />
            </div>
          </div>
          <div className="font-manrope font-extrabold text-2xl leading-none text-[#0B1F3A] mt-2.5 tabular-nums">
            {totalProfiles}
          </div>
          <div className="text-[11px] text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
            <span className="font-manrope tabular-nums">{stats.active} Active on page</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              HR Managers
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <IndianRupee size={15} />
            </div>
          </div>
          <div className="font-manrope font-extrabold text-2xl leading-none text-[#0B1F3A] mt-2.5 tabular-nums">
            {stats.hr}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Company-Wide Scope</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Branch Managers
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200/80 flex items-center justify-center text-blue-700 shrink-0">
              <Building2 size={15} />
            </div>
          </div>
          <div className="font-manrope font-extrabold text-2xl leading-none text-[#0B1F3A] mt-2.5 tabular-nums">
            {stats.bm}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Branch Assigned</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Credit Managers
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 border border-purple-200/80 flex items-center justify-center text-purple-700 shrink-0">
              <FileCheck size={15} />
            </div>
          </div>
          <div className="font-manrope font-extrabold text-2xl leading-none text-[#0B1F3A] mt-2.5 tabular-nums">
            {stats.cm}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Risk &amp; Underwriting</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-sm transition-shadow col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Field Officers (CRO)
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 shrink-0">
              <Briefcase size={15} />
            </div>
          </div>
          <div className="font-manrope font-extrabold text-2xl leading-none text-[#0B1F3A] mt-2.5 tabular-nums">
            {stats.cro}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Collections &amp; Routes</div>
        </div>
      </div>

      {/* ── Filters Bar ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 w-full min-w-0">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by Name, Username (@), Employee ID or Email..."
            className="h-10 w-full pl-9 pr-9 rounded-xl bg-slate-50/60 border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:bg-white text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCurrentPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/60 cursor-pointer"
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Role & Status Filters */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1 sm:flex-initial min-w-[180px]">
            <Filter size={14} className="text-[#9A7209] shrink-0" />
            <div className="relative w-full">
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="h-10 w-full appearance-none pl-3.5 pr-9 rounded-xl bg-slate-50/60 hover:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:outline-none transition-all"
              >
                <option value="all">All Roles</option>
                <option value="ADMIN">Super Administrator</option>
                <option value="HR">HR &amp; Payroll Manager</option>
                <option value="BRANCH_MANAGER">Branch Manager</option>
                <option value="CREDIT_MANAGER">Credit Manager</option>
                <option value="CRO">Customer Relationship Officer (CRO)</option>
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>
          </div>

          {/* Status Filter */}
          <div className="relative flex-1 sm:flex-initial min-w-[140px]">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className="h-10 w-full appearance-none pl-3.5 pr-9 rounded-xl bg-slate-50/60 hover:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:outline-none transition-all"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
            <ChevronDown
              size={14}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
          </div>

          {(searchQuery || roleFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setRoleFilter('all');
                setStatusFilter('all');
                setCurrentPage(1);
              }}
              className="h-10 px-3.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F4ECD6] text-[#7A5A0B] border border-[#E6D5A7] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ── Profiles List Table ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-display font-bold text-white tracking-wide uppercase">
              Staff Login Profiles Directory
            </h3>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs text-slate-200 font-manrope font-semibold tabular-nums">
            {totalProfiles} {totalProfiles === 1 ? 'Record' : 'Records'}
          </span>
        </div>

        <div className="overflow-x-auto w-full custom-scrollbar">
          {profiles.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mb-3">
                <UserCheck size={22} />
              </div>
              <h4 className="text-sm font-display font-bold text-[#0B1F3A]">No staff profiles found</h4>
              <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
                {searchQuery || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'No profiles match your active search filters.'
                  : 'No staff profiles have been created yet. Click "Create Staff Profile" to provision the first account.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreateForm(initialCreateForm);
                  setCreateErrors({});
                  if (branches.length > 0) {
                    setCreateForm((p) => ({ ...p, branchId: branches[0].id }));
                  }
                  setShowCreateModal(true);
                }}
                className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold transition-all shadow-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <UserPlus size={14} />
                <span>Create Staff Profile</span>
              </button>
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse min-w-[1020px]">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[#7A5A0B] font-semibold text-[11px] uppercase tracking-[0.06em]">
                  <th className="py-3.5 px-5 text-left whitespace-nowrap">Employee ID</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Staff Member</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Role</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Branch Assignment</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Login Username</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Created Date</th>
                  <th className="py-3.5 px-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.map((p) => {
                  const meta = STAFF_ROLE_META[p.role];
                  const rolePill = ROLE_TABLE_PILL[p.role];
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF8F3]/60 transition-colors">
                      {/* Employee ID */}
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/90 text-[#0B1F3A] text-[11px] font-manrope font-semibold tabular-nums whitespace-nowrap">
                          {p.employeeId}
                        </span>
                      </td>

                      {/* Staff Member */}
                      <td className="py-3.5 px-4">
                        <div className="font-display font-bold text-[#0B1F3A] text-[13px]">{p.fullName}</div>
                        <div className="text-[11.5px] text-slate-500 mt-0.5 truncate max-w-[230px]">{p.email}</div>
                        <div className="text-[11.5px] text-slate-500 font-manrope tabular-nums mt-0.5">+91 {p.mobile}</div>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          title={meta.label}
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${rolePill.className}`}
                        >
                          {rolePill.label}
                        </span>
                      </td>

                      {/* Branch Assignment */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-medium text-[#0B1F3A] whitespace-nowrap">
                          <Building2 size={13} className="text-[#9A7209] shrink-0" />
                          <span>{p.branchName || (p.role === 'HR' ? 'Corporate HQ (All Branches)' : 'Unassigned')}</span>
                        </div>
                      </td>

                      {/* Username */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-[#0B1F3A] font-semibold whitespace-nowrap">
                            @{p.username}
                          </span>
                          {p.mustChangePassword && (
                            <span
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] whitespace-nowrap"
                              title="Staff must change password upon next login"
                            >
                              Must Change Pwd
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(p)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                            p.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/90 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border-rose-200/90 hover:bg-rose-100'
                          }`}
                          title={p.status === 'active' ? 'Click to Deactivate' : 'Click to Activate'}
                        >
                          {p.status === 'active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          <span>{p.status === 'active' ? 'Active' : 'Inactive'}</span>
                        </button>
                      </td>

                      {/* Created Date */}
                      <td className="py-3.5 px-4 text-slate-600 font-manrope tabular-nums text-xs whitespace-nowrap">
                        {new Date(p.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50 border border-slate-200/90 transition-colors cursor-pointer shadow-2xs"
                            title="Edit Profile Details"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenReset(p)}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white text-[#9A7209] hover:text-[#7A5A0B] hover:bg-[#FAF8F3] border border-[#E6D5A7] transition-colors cursor-pointer shadow-2xs"
                            title="Reset Staff Password"
                          >
                            <Key size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProfile(p);
                              setShowDeleteModal(true);
                            }}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200/90 transition-colors cursor-pointer shadow-2xs"
                            title="Soft Delete Profile"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* ── Pagination / Summary Footer ── */}
        {(totalPages > 1 || totalProfiles > 0) && (
          <div className="px-6 py-3 border-t border-slate-100 bg-[#FAF8F3]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-manrope tabular-nums">
              {totalPages > 1 ? (
                <>
                  Showing page <strong className="text-[#0B1F3A]">{currentPage}</strong> of{' '}
                  <strong className="text-[#0B1F3A]">{totalPages}</strong> &bull; {totalProfiles}{' '}
                  total {totalProfiles === 1 ? 'record' : 'records'}
                </>
              ) : (
                <>
                  Showing <strong className="text-[#0B1F3A]">{profiles.length}</strong> of{' '}
                  <strong className="text-[#0B1F3A]">{totalProfiles}</strong> provisioned{' '}
                  {totalProfiles === 1 ? 'profile' : 'profiles'}
                </>
              )}
            </span>

            {totalPages > 1 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 text-[#0B1F3A] disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 text-[#0B1F3A] disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            ) : (
              <span className="font-manrope tabular-nums">
                Active on page:{' '}
                <strong className="text-emerald-700">{stats.active}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 1. CREATE STAFF PROFILE MODAL                               */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showCreateModal && (
            <div
              onClick={() => {
                if (!isSubmittingCreate) setShowCreateModal(false);
              }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-sm overflow-y-auto cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-2xl overflow-hidden my-6 cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
                      <UserPlus size={17} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-sm text-white tracking-wide truncate">
                        Create New Staff Login Profile
                      </h3>
                      <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                        Admin-Only Institutional Account Provisioning
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    disabled={isSubmittingCreate}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Full Name */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Full Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.fullName}
                        onChange={(e) => {
                          setCreateForm((p) => ({ ...p, fullName: e.target.value }));
                          validateCreateField('fullName', e.target.value);
                        }}
                        placeholder="e.g. Ramesh Sundaram"
                        className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                          createErrors.fullName
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                        }`}
                      />
                      {createErrors.fullName && (
                        <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.fullName}</p>
                      )}
                    </div>

                    {/* Employee ID */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Employee ID <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.employeeId}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setCreateForm((p) => ({ ...p, employeeId: val }));
                          validateCreateField('employeeId', val);
                        }}
                        placeholder="e.g. EMP-101"
                        className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-manrope font-semibold tabular-nums text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                          createErrors.employeeId
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                        }`}
                      />
                      {createErrors.employeeId && (
                        <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.employeeId}</p>
                      )}
                    </div>

                    {/* Email Address */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Email Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        value={createForm.email}
                        onChange={(e) => {
                          setCreateForm((p) => ({ ...p, email: e.target.value }));
                          validateCreateField('email', e.target.value);
                        }}
                        placeholder="e.g. ramesh@goldenleaf.finance"
                        className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                          createErrors.email
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                        }`}
                      />
                      {createErrors.email && (
                        <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.email}</p>
                      )}
                    </div>

                    {/* Mobile Number */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Mobile Number (10 Digits) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        maxLength={10}
                        value={createForm.mobile}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '');
                          setCreateForm((p) => ({ ...p, mobile: val }));
                          validateCreateField('mobile', val);
                        }}
                        placeholder="e.g. 9840123456"
                        className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-manrope font-semibold tabular-nums text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                          createErrors.mobile
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                        }`}
                      />
                      {createErrors.mobile && (
                        <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.mobile}</p>
                      )}
                    </div>

                    {/* Staff Role */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Staff Role <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={createForm.role}
                        onChange={(e) => {
                          const r = e.target.value as StaffRole;
                          setCreateForm((p) => ({ ...p, role: r }));
                          if (r === 'ADMIN' || r === 'HR') {
                            setCreateErrors((prev) => {
                              const n = { ...prev };
                              delete n.branchId;
                              return n;
                            });
                          }
                        }}
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:bg-white focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:outline-none cursor-pointer transition-all"
                      >
                        <option value="ADMIN">Super Administrator (Full Admin Authority)</option>
                        <option value="HR">HR &amp; Payroll Finance Manager</option>
                        <option value="BRANCH_MANAGER">Branch Manager</option>
                        <option value="CREDIT_MANAGER">Credit Manager</option>
                        <option value="CRO">Customer Relationship Officer (CRO)</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">{STAFF_ROLE_META[createForm.role].description}</p>
                    </div>

                    {/* Branch Assignment */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Branch Assignment{' '}
                        {createForm.role === 'ADMIN' || createForm.role === 'HR' ? (
                          <span className="text-slate-400 font-normal normal-case tracking-normal">(Optional for Admin &amp; HR)</span>
                        ) : (
                          <span className="text-rose-500">*</span>
                        )}
                      </label>
                      <select
                        value={createForm.branchId || ''}
                        onChange={(e) => {
                          setCreateForm((p) => ({ ...p, branchId: e.target.value }));
                          validateCreateField('branchId', e.target.value);
                        }}
                        className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none cursor-pointer transition-all ${
                          createErrors.branchId
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                        }`}
                      >
                        {createForm.role === 'HR' && <option value="">Corporate HQ (All Branches)</option>}
                        {createForm.role === 'CRO' && (
                          <option value="ALL">All Branches (Assignable Anywhere)</option>
                        )}
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.code})
                          </option>
                        ))}
                      </select>
                      {createErrors.branchId && (
                        <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.branchId}</p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-4 mt-2">
                    <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider mb-3">
                      Institutional Login Credentials
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Username */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                          Username <span className="text-rose-500">*</span>{' '}
                          <span className="text-[10px] text-slate-400 font-normal normal-case tracking-normal">(4-20 chars, no spaces)</span>
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-manrope font-bold">
                            @
                          </span>
                          <input
                            type="text"
                            value={createForm.username}
                            onChange={(e) => {
                              const val = e.target.value.toLowerCase().replace(/\s/g, '');
                              setCreateForm((p) => ({ ...p, username: val }));
                              validateCreateField('username', val);
                            }}
                            placeholder="e.g. staff.username"
                            className={`w-full h-10 pl-8 pr-3.5 rounded-xl bg-slate-50/60 border text-xs font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                              createErrors.username
                                ? 'border-rose-400 bg-rose-50/30'
                                : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                            }`}
                          />
                        </div>
                        {createErrors.username && (
                          <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.username}</p>
                        )}
                      </div>

                      {/* Status */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                          Account Status
                        </label>
                        <div className="h-10 flex items-center gap-4">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                            <input
                              type="radio"
                              name="status"
                              checked={createForm.status === 'active'}
                              onChange={() => setCreateForm((p) => ({ ...p, status: 'active' }))}
                              className="text-[#0B1F3A]"
                            />
                            <span>Active</span>
                          </label>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                            <input
                              type="radio"
                              name="status"
                              checked={createForm.status === 'inactive'}
                              onChange={() => setCreateForm((p) => ({ ...p, status: 'inactive' }))}
                              className="text-[#0B1F3A]"
                            />
                            <span>Inactive (Locked)</span>
                          </label>
                        </div>
                      </div>

                      {/* Password */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                            Password <span className="text-rose-500">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={handleGenerateCreatePassword}
                            className="text-[11px] font-bold text-[#9A7209] hover:text-[#7A5A0B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound size={12} />
                            <span>Generate Strong</span>
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showCreatePassword ? 'text' : 'password'}
                            value={createForm.password}
                            onChange={(e) => {
                              setCreateForm((p) => ({ ...p, password: e.target.value }));
                              validateCreateField('password', e.target.value);
                            }}
                            placeholder="Min 8 chars, Aa, 123, !@#"
                            className={`w-full h-10 pl-3.5 pr-9 rounded-xl bg-slate-50/60 border text-xs font-manrope font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                              createErrors.password
                                ? 'border-rose-400 bg-rose-50/30'
                                : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowCreatePassword((p) => !p)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                          >
                            {showCreatePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        </div>
                        {createErrors.password && (
                          <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.password}</p>
                        )}
                      </div>

                      {/* Confirm Password */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                          Confirm Password <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type={showCreatePassword ? 'text' : 'password'}
                          value={createForm.confirmPassword}
                          onChange={(e) => {
                            setCreateForm((p) => ({ ...p, confirmPassword: e.target.value }));
                            validateCreateField('confirmPassword', e.target.value);
                          }}
                          placeholder="Retype password"
                          className={`w-full h-10 px-3.5 rounded-xl bg-slate-50/60 border text-xs font-manrope font-semibold text-[#0B1F3A] focus:bg-white focus:outline-none transition-all ${
                            createErrors.confirmPassword
                              ? 'border-rose-400 bg-rose-50/30'
                              : 'border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15'
                          }`}
                        />
                        {createErrors.confirmPassword && (
                          <p className="text-[11px] text-rose-500 font-semibold mt-1">{createErrors.confirmPassword}</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="mustChangePassword"
                        checked={createForm.mustChangePassword}
                        onChange={(e) => setCreateForm((p) => ({ ...p, mustChangePassword: e.target.checked }))}
                        className="rounded text-[#0B1F3A] cursor-pointer"
                      />
                      <label htmlFor="mustChangePassword" className="text-xs text-slate-600 font-medium cursor-pointer">
                        Force staff member to change password upon initial login (Recommended)
                      </label>
                    </div>
                  </div>

                  {/* Footer Buttons */}
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(false)}
                      disabled={isSubmittingCreate}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingCreate}
                      className="h-10 inline-flex items-center gap-2 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus size={14} strokeWidth={2.25} />
                      <span>{isSubmittingCreate ? 'Provisioning...' : 'Provision Staff Profile'}</span>
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 2. ONE-TIME CREDENTIALS REVEAL MODAL                        */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showCredentialsModal && revealedCredentials && (
            <div
              onClick={() => setShowCredentialsModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-lg overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                      <CheckCircle2 size={21} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-white tracking-wide truncate">
                        {revealedCredentials.actionType === 'CREATED'
                          ? 'Staff Profile Provisioned!'
                          : 'Staff Password Reset!'}
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5 truncate">One-time plain text credential handover</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCredentialsModal(false)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-6 space-y-4">
                  <div className="bg-[#FAF8F3]/75 rounded-2xl border border-[#E6D5A7]/80 p-4 space-y-2.5 font-sans">
                    <div className="flex items-center justify-between border-b border-[#E6D5A7]/50 pb-2">
                      <span className="text-xs text-slate-500 font-medium">Staff Member</span>
                      <span className="text-xs font-bold text-[#0B1F3A]">{revealedCredentials.profile.fullName}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E6D5A7]/50 pb-2">
                      <span className="text-xs text-slate-500 font-medium">Employee ID</span>
                      <span className="text-xs font-manrope font-bold tabular-nums text-[#0B1F3A]">
                        {revealedCredentials.profile.employeeId}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E6D5A7]/50 pb-2">
                      <span className="text-xs text-slate-500 font-medium">Assigned Role</span>
                      <span className="text-xs font-bold text-[#0B1F3A]">
                        {STAFF_ROLE_META[revealedCredentials.profile.role].label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E6D5A7]/50 pb-2">
                      <span className="text-xs text-slate-500 font-medium">Branch</span>
                      <span className="text-xs font-semibold text-[#0B1F3A]">
                        {revealedCredentials.profile.branchName || 'Corporate HQ'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E6D5A7]/50 pb-2">
                      <span className="text-xs text-slate-500 font-semibold">Login Username</span>
                      <span className="text-xs font-manrope font-bold text-[#0B1F3A] bg-white px-2.5 py-0.5 rounded-md border border-slate-200/90">
                        @{revealedCredentials.profile.username}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-slate-500 font-semibold">Login Password</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-manrope font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/90 px-2.5 py-1 rounded-lg">
                          {showRevealedPassword ? revealedCredentials.plainPassword : '••••••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowRevealedPassword((p) => !p)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F3A] hover:bg-white cursor-pointer transition-colors"
                        >
                          {showRevealedPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleCopyAllCredentials}
                      className="h-10 w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm transition-all cursor-pointer"
                    >
                      {copiedKey ? <Check size={15} className="text-emerald-800" /> : <Copy size={15} />}
                      <span>{copiedKey ? 'Credentials Copied!' : 'Copy Credential Memo'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCredentialsModal(false)}
                      className="h-10 w-full sm:w-auto px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#132F58] text-white font-semibold text-xs border border-[#D4AF37]/40 transition-colors cursor-pointer"
                    >
                      Done &amp; Dismiss
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 3. EDIT STAFF PROFILE MODAL                                 */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showEditModal && selectedProfile && (
            <div
              onClick={() => setShowEditModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-lg overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Edit2 size={16} className="text-[#D4AF37] shrink-0" />
                    <h3 className="font-display font-bold text-sm text-white truncate">
                      Edit Profile (@{selectedProfile.username})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={editForm.fullName || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={editForm.email || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                      Mobile Number
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={editForm.mobile || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, mobile: e.target.value.replace(/\D/g, '') }))}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-manrope font-semibold tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Staff Role
                      </label>
                      <select
                        value={editForm.role}
                        onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value as StaffRole }))}
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 cursor-pointer transition-all"
                      >
                        <option value="ADMIN">Super Administrator</option>
                        <option value="HR">HR Manager</option>
                        <option value="BRANCH_MANAGER">Branch Manager</option>
                        <option value="CREDIT_MANAGER">Credit Manager</option>
                        <option value="CRO">CRO</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Branch
                      </label>
                      <select
                        value={editForm.branchId || ''}
                        onChange={(e) => setEditForm((p) => ({ ...p, branchId: e.target.value }))}
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 cursor-pointer transition-all"
                      >
                        {editForm.role === 'HR' && <option value="">Corporate HQ</option>}
                        {editForm.role === 'CRO' && (
                          <option value="ALL">All Branches (Assignable Anywhere)</option>
                        )}
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowEditModal(false)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm cursor-pointer transition-all"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 4. RESET PASSWORD MODAL                                     */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showResetModal && selectedProfile && (
            <div
              onClick={() => setShowResetModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-md overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Key size={16} className="text-[#D4AF37] shrink-0" />
                    <h3 className="font-display font-bold text-sm text-white truncate">
                      Reset Password (@{selectedProfile.username})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleResetSubmit} className="p-6 space-y-4">
                  <div className="text-xs text-slate-600 bg-[#FAF8F3] border border-[#E6D5A7]/80 rounded-xl p-3">
                    Setting a new password will force <strong className="text-[#0B1F3A]">@{selectedProfile.username}</strong> to change it on their
                    next login.
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                        New Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const g = generateStrongPassword();
                          setResetPasswordVal(g);
                          setResetConfirmVal(g);
                          setShowResetPassword(true);
                        }}
                        className="text-[11px] font-bold text-[#9A7209] hover:text-[#7A5A0B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound size={12} />
                        <span>Generate Strong</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showResetPassword ? 'text' : 'password'}
                        value={resetPasswordVal}
                        onChange={(e) => setResetPasswordVal(e.target.value)}
                        className="w-full h-10 pl-3.5 pr-9 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                      >
                        {showResetPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      value={resetConfirmVal}
                      onChange={(e) => setResetConfirmVal(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                  </div>

                  {resetError && <p className="text-xs text-rose-500 font-semibold">{resetError}</p>}

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowResetModal(false)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm cursor-pointer transition-all"
                    >
                      Reset &amp; Reveal Password
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 5. SOFT DELETE CONFIRMATION MODAL                            */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showDeleteModal && selectedProfile && (
            <div
              onClick={() => setShowDeleteModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-md p-6 text-center cursor-default font-sans"
              >
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200/90 text-rose-600 flex items-center justify-center mx-auto mb-3">
                  <Trash2 size={22} />
                </div>
                <h3 className="font-display font-bold text-base text-[#0B1F3A]">Delete Staff Profile?</h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Are you sure you want to delete profile for <strong className="text-[#0B1F3A]">{selectedProfile.fullName}</strong> (@
                  {selectedProfile.username})? This is an institutional soft-delete; login access will be immediately
                  revoked.
                </p>
                <div className="flex items-center justify-center gap-2.5 mt-6">
                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(false)}
                    className="h-10 px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
                  >
                    Confirm Delete
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* 6. IMMUTABLE AUDIT TRAIL MODAL                              */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showAuditModal && (
            <div
              onClick={() => setShowAuditModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-3xl overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText size={16} className="text-[#D4AF37] shrink-0" />
                    <h3 className="font-display font-bold text-sm text-white truncate">
                      Staff Provisioning Audit Trail (Append-Only)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAuditModal(false)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
                  {auditLogs.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-8">No audit events recorded yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="p-3.5 rounded-2xl bg-[#FAF8F3]/70 border border-[#E6D5A7]/70 text-xs">
                          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                            <span className="font-bold text-[#0B1F3A]">
                              @{log.targetUsername} &mdash; <span className="text-[#7A5A0B]">{log.action}</span>
                            </span>
                            <span className="text-[11px] font-manrope tabular-nums text-slate-500">
                              {new Date(log.timestamp).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Actor: <strong className="text-[#0B1F3A]">{log.actorRole}</strong> (<span className="font-manrope tabular-nums">{log.actorId}</span>) &bull; IP:{' '}
                            <span className="font-manrope tabular-nums">{log.ipAddress}</span>
                          </div>
                          {log.newValue && (
                            <pre className="mt-2 p-2.5 rounded-xl bg-white border border-slate-200/80 text-[10.5px] font-code text-slate-700 overflow-x-auto">
                              {JSON.stringify(log.newValue, null, 2)}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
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

export default StaffProfileManagementPage;

