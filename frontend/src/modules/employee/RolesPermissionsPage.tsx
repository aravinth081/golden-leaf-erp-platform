// ──────────────────────────────────────────────────
// Golden Leaf Finance — Roles & User Accounts Management (Admin)
// Role Authorization, Account Provisioning, Credentials & Session Tracking
// • Admin, Branch Manager, Credit Manager, Customer Relationship Officer (CRO)
// • Create Account with Username & Password
// • Edit Username & Credentials
// • Hold / Suspend / Activate Account
// • Remove / Delete Account
// • Account Creation Timestamp (Date & Time)
// • Live Online / Offline Presence Tracking
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, UserPlus, Shield, Key, Lock, Eye, EyeOff, CheckCircle2,
  AlertTriangle, X, Edit2, Trash2, PauseCircle, PlayCircle, Clock,
  Calendar, Search, Filter, RotateCcw, Building2, MapPin, Check,
  ChevronDown, Activity, Phone, Mail, Sparkles, UserCheck, ShieldAlert,
  PhoneCall, Copy, ShieldCheck, DollarSign, FileCheck, Wallet, Loader2
} from 'lucide-react';
import { PageHeader } from '../../components/ui';
import { useUIStore, useAuthStore } from '../../store';
import { getStoredBranches } from '../../services/branchService';
import { canManageUser, isAdminOrSuperAdminRole, type UserRole } from '../../types/auth.types';
import { filterVisibleRecordsForActor } from '../../utils/adminVisibility';
import {
  fetchStaffUsersFromSupabase,
  createOrUpdateStaffAccount,
  deleteStaffProfile,
  staffRoleToUserRole,
  MASTER_ADMIN_PROFILE,
  getStoredStaffProfiles,
} from '../../services/staffService';
import {
  type UserPresenceRecord,
  readCachedPresenceRecords,
  subscribeToPresenceUpdates,
  resolveAccountPresence,
  markUserOfflineByIdentity,
} from '../../services/presenceService';

export type UserRoleType = 'admin' | 'hr_payroll_manager' | 'branch_manager' | 'credit_manager' | 'collection_agent';

export interface UserAccount {
  id: string;
  name: string;
  username: string;
  password?: string;
  role: UserRoleType;
  branchName: string;
  status: 'active' | 'on_hold';
  isOnline: boolean;
  lastSeen: string;
  createdAt: string;
  phone: string;
  email: string;
}

const STORAGE_KEY = 'golden_leaf_roles_user_accounts_master';

const ROLE_METADATA: Record<UserRoleType, { label: string; tag: string; badgeClass: string }> = {
  admin: {
    label: 'Admin',
    tag: 'System Master Authority',
    badgeClass: 'bg-[#0B1F3A] text-[#D4AF37] border border-[#D4AF37]/40',
  },
  hr_payroll_manager: {
    label: 'HR & Payroll Finance Manager',
    tag: 'Corporate HR, Compensation & Statutory Compliance',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-300',
  },
  branch_manager: {
    label: 'Branch Manager',
    tag: 'Cluster & Branch Operations',
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  credit_manager: {
    label: 'Credit Manager',
    tag: 'KYC & Risk Underwriting',
    badgeClass: 'bg-purple-50 text-purple-700 border border-purple-200',
  },
  collection_agent: {
    label: 'Customer Relationship Officer (CRO)',
    tag: 'Recovery & Route Receipts',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
};

const RoleIcon: React.FC<{ role: UserRoleType; size?: number; className?: string }> = ({ role, size = 14, className }) => {
  switch (role) {
    case 'admin':
      return <ShieldCheck size={size} className={className || 'text-[#D4AF37]'} />;
    case 'hr_payroll_manager':
      return <DollarSign size={size} className={className || 'text-amber-600'} />;
    case 'branch_manager':
      return <Building2 size={size} className={className || 'text-blue-600'} />;
    case 'credit_manager':
      return <FileCheck size={size} className={className || 'text-purple-600'} />;
    case 'collection_agent':
      return <Wallet size={size} className={className || 'text-emerald-600'} />;
    default:
      return <Shield size={size} className={className} />;
  }
};

export const RolesPermissionsPage: React.FC = () => {
  const { addToast } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentActorRole = (currentUser?.customClaims?.role || 'admin') as UserRole;
  const isAdminActor = isAdminOrSuperAdminRole(currentActorRole);

  // Hierarchically assignable roles for the current user
  const assignableRoles: UserRoleType[] = (
    ['admin', 'hr_payroll_manager', 'branch_manager', 'credit_manager', 'collection_agent'] as UserRoleType[]
  ).filter((r) => canManageUser(currentActorRole, r));

  // Retrieve stored accounts (cached + synced with Supabase PostgreSQL)
  const [accounts, setAccounts] = useState<UserAccount[]>(() => {
    try {
      const storedProfiles = getStoredStaffProfiles(currentActorRole);
      if (storedProfiles && storedProfiles.length > 0) {
        const mapped = storedProfiles.map((p) => ({
          id: p.id,
          name: p.fullName,
          username: p.username,
          role: staffRoleToUserRole(p.role) as UserRoleType,
          branchName: p.branchName || 'Main Branch (Chennai)',
          status: (p.status === 'inactive' ? 'on_hold' : 'active') as 'active' | 'on_hold',
          isOnline: false,
          lastSeen: 'Offline',
          createdAt: new Date(p.createdAt).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          phone: `+91 ${p.mobile}`,
          email: p.email,
        }));

        // Deduplicate accounts by clean username (removing leading and trailing @)
        const unique: UserAccount[] = [];
        const seen = new Set<string>();
        mapped.forEach((acc) => {
          const key = (acc.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '');
          if (!seen.has(key)) {
            seen.add(key);
            unique.push({
              ...acc,
              username: acc.username.replace(/^@+|@+$/g, ''),
            });
          }
        });
        return filterVisibleRecordsForActor(unique, currentActorRole);
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const unique: UserAccount[] = [];
          const seen = new Set<string>();
          parsed.forEach((acc: UserAccount) => {
            const key = (acc.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '');
            if (!seen.has(key)) {
              seen.add(key);
              unique.push({
                ...acc,
                username: (acc.username || '').replace(/^@+|@+$/g, ''),
              });
            }
          });
          return filterVisibleRecordsForActor(unique, currentActorRole);
        }
      }
    } catch (e) {
      console.error('Failed to load accounts from localStorage', e);
    }
    if (!isAdminActor) {
      return [];
    }
    return [
      {
        id: MASTER_ADMIN_PROFILE.id,
        name: MASTER_ADMIN_PROFILE.fullName,
        username: MASTER_ADMIN_PROFILE.username,
        role: 'admin',
        branchName: 'Corporate HQ (All Branches)',
        status: 'active',
        isOnline: false,
        lastSeen: 'Offline',
        createdAt: '01 Jan 2026',
        phone: '+91 9840000001',
        email: MASTER_ADMIN_PROFILE.email,
      },
    ];
  });

  // Live Presence state (synced from Supabase + Realtime Presence across all roles)
  const [presenceRecords, setPresenceRecords] = useState<UserPresenceRecord[]>(() =>
    readCachedPresenceRecords()
  );
  const [realtimeOnlineMap, setRealtimeOnlineMap] = useState<Map<string, string>>(() => new Map());
  const [presenceTick, setPresenceTick] = useState(0);

  // Available branches from branchService
  const [branches, setBranches] = useState<string[]>([]);

  // Modal & Action Locks
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<UserAccount | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<UserAccount | null>(null);
  const [accountToHold, setAccountToHold] = useState<UserAccount | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const isCreatingRef = useRef(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const isSavingEditRef = useRef(false);
  const isSyncingRef = useRef(false);

  useEffect(() => {
    const unsubscribePresence = subscribeToPresenceUpdates((records, rtMap) => {
      setPresenceRecords(records);
      setRealtimeOnlineMap(rtMap);
    });
    const ttlCheckTimer = window.setInterval(() => {
      setPresenceTick((t) => t + 1);
    }, 60 * 1000); // Reduced from 15s → 60s to match heartbeat interval

    return () => {
      unsubscribePresence();
      window.clearInterval(ttlCheckTimer);
    };
  }, []);

  useEffect(() => {
    const list = getStoredBranches().map((b) => b.name);
    setBranches(list);

    const syncAccountsFromCloud = () => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      fetchStaffUsersFromSupabase(currentActorRole)
        .then((profiles) => {
          if (profiles && profiles.length > 0) {
            const mappedAccounts: UserAccount[] = profiles.map((p) => ({
              id: p.id,
              name: p.fullName,
              username: (p.username || '').replace(/^@+|@+$/g, ''),
              role: staffRoleToUserRole(p.role) as UserRoleType,
              branchName: p.branchName || 'Main Branch (Chennai)',
              status: (p.status === 'inactive' ? 'on_hold' : 'active') as 'active' | 'on_hold',
              isOnline: false,
              lastSeen: 'Offline',
              createdAt: new Date(p.createdAt).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
              phone: `+91 ${p.mobile}`,
              email: p.email,
            }));

            // Deduplicate by clean username to prevent duplicate cards
            const uniqueAccounts: UserAccount[] = [];
            const seen = new Set<string>();
            mappedAccounts.forEach((acc) => {
              const key = (acc.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '');
              if (!seen.has(key)) {
                seen.add(key);
                uniqueAccounts.push(acc);
              }
            });

            setAccounts(filterVisibleRecordsForActor(uniqueAccounts, currentActorRole));
          }
        })
        .finally(() => {
          isSyncingRef.current = false;
        });
    };

    const handleStaffUpdated = (ev: Event) => {
      if ((ev as CustomEvent)?.detail?.source === 'roles_page') return;
      syncAccountsFromCloud();
    };

    syncAccountsFromCloud();
    window.addEventListener('focus', syncAccountsFromCloud);
    window.addEventListener('glf-staff-updated', handleStaffUpdated);
    return () => {
      window.removeEventListener('focus', syncAccountsFromCloud);
      window.removeEventListener('glf-staff-updated', handleStaffUpdated);
    };
  }, []);

  // Save to localStorage on change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
    } catch (e) {
      console.error('Failed to persist accounts', e);
    }
  }, [accounts]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRoleType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'active' | 'on_hold'>('all');

  // Form State for Create Account
  const [createForm, setCreateForm] = useState({
    name: '',
    username: '',
    password: '',
    role: 'branch_manager' as UserRoleType,
    branchName: 'Main Branch (Chennai)',
    phone: '',
    email: '',
    status: 'active' as 'active' | 'on_hold',
    isOnline: false,
  });

  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Edit Form State
  const [editForm, setEditForm] = useState({
    name: '',
    username: '',
    password: '',
    role: 'branch_manager' as UserRoleType,
    branchName: '',
    phone: '',
    email: '',
  });

  // Close modals on Escape key (unless an account save/create request is in-flight)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!isCreatingRef.current) setShowCreateModal(false);
        if (!isSavingEditRef.current) setEditingAccount(null);
        setAccountToDelete(null);
        setAccountToHold(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Format current date and time
  const getCurrentFormattedDateTime = () => {
    const now = new Date();
    return now.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  // Quick Contact & Copy State
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const handleCopyPhone = (e: React.MouseEvent, phone: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(phone.replace(/\s+/g, ''));
    setCopiedPhone(phone);
    addToast({
      type: 'success',
      title: 'Copied',
      message: `Phone number ${phone} copied to clipboard!`,
    });
    setTimeout(() => setCopiedPhone(null), 2000);
  };

  // Open Edit Modal
  const handleOpenEdit = (acc: UserAccount) => {
    if (!canManageUser(currentActorRole, acc.role)) {
      addToast({
        type: 'error',
        title: 'Action Prohibited',
        message: `Hierarchy violation: Role [${currentActorRole}] cannot edit or reassign an account of role [${ROLE_METADATA[acc.role]?.label || acc.role}].`,
      });
      return;
    }
    setEditingAccount(acc);
    setEditForm({
      name: acc.name,
      username: acc.username,
      password: acc.password || '',
      role: acc.role,
      branchName: acc.branchName,
      phone: acc.phone,
      email: acc.email,
    });
  };

  // Handle Create Account Submission
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingRef.current) return;

    if (!createForm.name.trim() || !createForm.username.trim() || !createForm.password.trim()) {
      addToast({ type: 'error', title: 'Validation Error', message: 'Name, username, and password are required.' });
      return;
    }

    if (!canManageUser(currentActorRole, createForm.role)) {
      addToast({
        type: 'error',
        title: 'Hierarchy Violation',
        message: `Your role [${currentActorRole}] is not authorized to create accounts with role [${ROLE_METADATA[createForm.role]?.label || createForm.role}].`,
      });
      return;
    }

    const cleanUsername = (createForm.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '').replace(/\s+/g, '.');

    // Check username uniqueness
    if (accounts.some((a) => (a.username || '').toLowerCase().replace(/^@+|@+$/g, '') === cleanUsername)) {
      addToast({ type: 'error', title: 'Username Taken', message: `Username "${cleanUsername}" is already in use. Please choose another.` });
      return;
    }

    isCreatingRef.current = true;
    setIsCreating(true);
    try {
      const createdStaff = await createOrUpdateStaffAccount({
        name: createForm.name.trim(),
        username: cleanUsername,
        password: createForm.password.trim(),
        role: createForm.role,
        branchName: createForm.branchName || branches[0] || 'Main Branch (Chennai)',
        phone: createForm.phone.trim() || '9840100000',
        email: createForm.email.trim() || `${cleanUsername}@goldenleaf.finance`,
        status: createForm.status,
      }, currentUser || { uid: 'admin', email: 'admin@goldenleaf.finance', displayName: 'Administrator', photoURL: null, phoneNumber: null, emailVerified: true, customClaims: { role: 'admin', companyId: 'default' } });

      const newAccount: UserAccount = {
        id: createdStaff.id,
        name: createdStaff.fullName,
        username: (createdStaff.username || '').replace(/^@+|@+$/g, ''),
        role: createForm.role,
        branchName: createdStaff.branchName || 'Main Branch (Chennai)',
        status: createForm.status,
        isOnline: false,
        lastSeen: 'Offline',
        createdAt: getCurrentFormattedDateTime(),
        phone: `+91 ${createdStaff.mobile}`,
        email: createdStaff.email,
      };

      setAccounts((prev) => [newAccount, ...prev.filter(a => a.id !== newAccount.id && (a.username || '').toLowerCase().replace(/^@+|@+$/g, '') !== cleanUsername)]);
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'roles_page' } }));
      addToast({
        type: 'success',
        title: 'Account Created in Supabase',
        message: `${ROLE_METADATA[newAccount.role].label} account created for @${newAccount.username}. Credentials ready for login.`,
      });

      setShowCreateModal(false);
      setCreateForm({
        name: '',
        username: '',
        password: '',
        role: 'branch_manager',
        branchName: branches[0] || 'Main Branch (Chennai)',
        phone: '',
        email: '',
        status: 'active',
        isOnline: false,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Creation Failed',
        message: err.message || 'Failed to save account in Supabase.',
      });
    } finally {
      isCreatingRef.current = false;
      setIsCreating(false);
    }
  };

  // Handle Save Edited Account
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingEditRef.current || !editingAccount) return;
    if (!editForm.name.trim() || !editForm.username.trim()) {
      addToast({ type: 'error', title: 'Validation Error', message: 'Name and username cannot be empty.' });
      return;
    }

    const cleanUsername = (editForm.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '').replace(/\s+/g, '.');

    if (editingAccount.role === 'admin' && editForm.role !== 'admin') {
      addToast({
        type: 'error',
        title: 'Protected Admin Authority',
        message: 'Admin and Super Admin accounts cannot be demoted or reassigned to a branch role.',
      });
      return;
    }

    if (!canManageUser(currentActorRole, editForm.role)) {
      addToast({
        type: 'error',
        title: 'Hierarchy Violation',
        message: `Your role [${currentActorRole}] is not authorized to assign role [${ROLE_METADATA[editForm.role]?.label || editForm.role}].`,
      });
      return;
    }

    // Check username uniqueness if changed
    const currentCleanUsername = (editingAccount.username || '').toLowerCase().replace(/^@+|@+$/g, '');
    if (
      cleanUsername !== currentCleanUsername &&
      accounts.some((a) => a.id !== editingAccount.id && (a.username || '').toLowerCase().replace(/^@+|@+$/g, '') === cleanUsername)
    ) {
      addToast({ type: 'error', title: 'Username Taken', message: `Username "${cleanUsername}" is already in use.` });
      return;
    }

    isSavingEditRef.current = true;
    setIsSavingEdit(true);
    try {
      await createOrUpdateStaffAccount({
        id: editingAccount.id,
        name: editForm.name.trim(),
        username: cleanUsername,
        password: editForm.password ? editForm.password.trim() : undefined,
        role: editForm.role,
        branchName: editForm.branchName || editingAccount.branchName,
        phone: editForm.phone.trim() || editingAccount.phone,
        email: editForm.email.trim() || editingAccount.email,
        status: editingAccount.status,
      }, currentUser || { uid: 'admin', email: 'admin@goldenleaf.finance', displayName: 'Administrator', photoURL: null, phoneNumber: null, emailVerified: true, customClaims: { role: 'admin', companyId: 'default' } });

      setAccounts((prev) => {
        const updated = prev.map((a) =>
          a.id === editingAccount.id || (a.username || '').toLowerCase().replace(/^@+|@+$/g, '') === cleanUsername
            ? {
                ...a,
                id: editingAccount.id,
                name: editForm.name.trim(),
                username: cleanUsername,
                role: editForm.role,
                branchName: editForm.branchName || a.branchName,
                phone: editForm.phone.trim() || a.phone,
                email: editForm.email.trim() || a.email,
              }
            : a
        );
        const seen = new Set<string>();
        return updated.filter((item) => {
          const key = (item.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      });
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'roles_page' } }));

      addToast({
        type: 'success',
        title: 'Account Updated in Supabase',
        message: `Account @${cleanUsername} updated successfully.`,
      });
      setEditingAccount(null);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Failed to update account in Supabase.',
      });
    } finally {
      isSavingEditRef.current = false;
      setIsSavingEdit(false);
    }
  };

  // Toggle Hold / Active status
  const handleToggleHold = async (acc: UserAccount) => {
    if (!canManageUser(currentActorRole, acc.role)) {
      addToast({
        type: 'error',
        title: 'Action Prohibited',
        message: `Hierarchy violation: Role [${currentActorRole}] cannot modify hold status for an account of role [${ROLE_METADATA[acc.role]?.label || acc.role}].`,
      });
      setAccountToHold(null);
      return;
    }
    const newStatus = acc.status === 'active' ? 'on_hold' : 'active';
    try {
      await createOrUpdateStaffAccount({
        id: acc.id,
        name: acc.name,
        username: acc.username,
        role: acc.role,
        branchName: acc.branchName,
        phone: acc.phone,
        email: acc.email,
        status: newStatus,
      }, currentUser || { uid: 'admin', email: 'admin@goldenleaf.finance', displayName: 'Administrator', photoURL: null, phoneNumber: null, emailVerified: true, customClaims: { role: 'admin', companyId: 'default' } });

      setAccounts((prev) =>
        prev.map((a) =>
          a.id === acc.id
            ? {
                ...a,
                status: newStatus,
                isOnline: newStatus === 'on_hold' ? false : a.isOnline,
                lastSeen: newStatus === 'on_hold' ? `Placed on hold on ${getCurrentFormattedDateTime()}` : a.lastSeen,
              }
            : a
        )
      );
      if (newStatus === 'on_hold') {
        void markUserOfflineByIdentity({
          userId: acc.id,
          username: acc.username,
          displayName: acc.name,
          email: acc.email,
          role: acc.role,
        });
      }
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'roles_page' } }));

      addToast({
        type: newStatus === 'on_hold' ? 'warning' : 'success',
        title: newStatus === 'on_hold' ? 'Account Placed On Hold' : 'Account Re-Activated',
        message: `@${acc.username} is now ${newStatus === 'on_hold' ? 'On Hold (Suspended)' : 'Active'} in Supabase.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Hold Status Failed', message: err.message });
    } finally {
      setAccountToHold(null);
    }
  };

  // Confirm Delete Account
  const handleConfirmDelete = async () => {
    if (!accountToDelete) return;
    if (!canManageUser(currentActorRole, accountToDelete.role)) {
      addToast({
        type: 'error',
        title: 'Action Prohibited',
        message: `Hierarchy violation: Role [${currentActorRole}] cannot delete an account of role [${ROLE_METADATA[accountToDelete.role]?.label || accountToDelete.role}].`,
      });
      setAccountToDelete(null);
      return;
    }
    const removedId = accountToDelete.id;
    const removedName = accountToDelete.name;
    const removedUsername = accountToDelete.username;
    try {
      await deleteStaffProfile(
        accountToDelete.id,
        currentUser || {
          uid: 'admin',
          email: 'admin@goldenleaf.finance',
          displayName: 'Administrator',
          photoURL: null,
          phoneNumber: null,
          emailVerified: true,
          customClaims: { role: 'admin', companyId: 'default' },
        }
      );
      void markUserOfflineByIdentity({
        userId: removedId,
        username: removedUsername,
        displayName: removedName,
        email: accountToDelete.email,
        role: accountToDelete.role,
      });
      setAccounts((prev) =>
        prev.filter(
          (a) =>
            a.id !== removedId &&
            a.username.toLowerCase() !== removedUsername.toLowerCase()
        )
      );
      window.dispatchEvent(new CustomEvent('glf-staff-updated', { detail: { source: 'roles_page' } }));
      addToast({
        type: 'info',
        title: 'Account Removed',
        message: `Account @${removedUsername} (${removedName}) permanently deleted from Supabase.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Delete Failed', message: err.message });
    } finally {
      setAccountToDelete(null);
    }
  };

  // Merge live login/logout presence across all roles into accounts list
  const accountsWithPresence = useMemo(() => {
    void presenceTick;
    return accounts.map((acc) => {
      const resolved = resolveAccountPresence(
        acc,
        presenceRecords,
        realtimeOnlineMap,
        currentUser,
        isAuthenticated
      );
      return {
        ...acc,
        isOnline: resolved.isOnline,
        lastSeen: resolved.lastSeen,
      };
    });
  }, [accounts, presenceRecords, realtimeOnlineMap, currentUser, isAuthenticated, presenceTick]);

  // Metrics
  const totalCount = accountsWithPresence.length;
  const onlineCount = accountsWithPresence.filter((a) => a.isOnline).length;
  const activeCount = accountsWithPresence.filter((a) => a.status === 'active').length;
  const holdCount = accountsWithPresence.filter((a) => a.status === 'on_hold').length;

  // Filtered Accounts with guaranteed deduplication by clean username
  const displayedAccounts = (() => {
    const seen = new Set<string>();
    return accountsWithPresence
      .filter((a) => {
        // Role filter
        if (roleFilter !== 'all' && a.role !== roleFilter) return false;
        // Status filter
        if (statusFilter === 'online' && !a.isOnline) return false;
        if (statusFilter === 'active' && a.status !== 'active') return false;
        if (statusFilter === 'on_hold' && a.status !== 'on_hold') return false;
        // Search
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = a.name.toLowerCase().includes(q);
          const matchUsername = a.username.toLowerCase().includes(q);
          const matchBranch = a.branchName.toLowerCase().includes(q);
          const matchRole = ROLE_METADATA[a.role]?.label.toLowerCase().includes(q);
          if (!matchName && !matchUsername && !matchBranch && !matchRole) return false;
        }
        return true;
      })
      .filter((acc) => {
        const key = (acc.username || '').trim().toLowerCase().replace(/^@+|@+$/g, '');
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  })();

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 font-sans pb-12 w-full min-w-0 max-w-full">
      {/* ── 1. PAGE HEADER ── */}
      <PageHeader
        title="Roles & User Account Access"
        subtitle="Provision accounts with username and password, manage role authorization, status hold controls, and live activity tracking."
        breadcrumbs={[
          { label: 'Employee Management', href: '/employees' },
          { label: 'Roles & User Accounts' },
        ]}
        actions={
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0B1F3A] to-[#15345E] hover:from-[#15345E] hover:to-[#0B1F3A] text-white font-semibold text-xs transition-all shadow-sm border border-[#D4AF37]/50 active:scale-95 cursor-pointer"
          >
            <UserPlus size={15} className="text-[#D4AF37]" />
            <span>Create User Account</span>
          </button>
        }
      />

      {/* ── 2. KPI SUMMARY METRIC CARDS ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Accounts */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              Total Accounts
            </span>
            <div className="text-2xl sm:text-3xl font-black text-[#0B1F3A] mt-1 font-manrope">
              {totalCount}
            </div>
            <span className="text-[10px] text-[#94A3B8] mt-0.5 block truncate">
              Across 5 platform roles
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A]/5 border border-[#0B1F3A]/10 flex items-center justify-center text-[#0B1F3A]">
            <Users size={20} className="text-[#D4AF37]" />
          </div>
        </div>

        {/* Online Now */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              Online Now
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 font-manrope flex items-center gap-2">
              {onlineCount}
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping inline-block" />
            </div>
            <span className="text-[10px] text-emerald-700/80 mt-0.5 block truncate font-medium">
              Active sessions currently
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <Activity size={20} />
          </div>
        </div>

        {/* Active Accounts */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              Active Users
            </span>
            <div className="text-2xl sm:text-3xl font-black text-[#0B1F3A] mt-1 font-manrope">
              {activeCount}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block truncate">
              Authorized login status
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
            <CheckCircle2 size={20} />
          </div>
        </div>

        {/* On Hold Accounts */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
              On Hold / Suspended
            </span>
            <div className="text-2xl sm:text-3xl font-black text-amber-600 mt-1 font-manrope">
              {holdCount}
            </div>
            <span className="text-[10px] text-amber-700/80 mt-0.5 block truncate font-medium">
              Access temporarily restricted
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
            <PauseCircle size={20} />
          </div>
        </div>
      </div>

      {/* ── 3. MASTER USER ACCOUNTS DIRECTORY ── */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_1px_3px_rgba(11,31,58,0.04),0_4px_12px_rgba(11,31,58,0.02)] overflow-hidden">
        {/* Card Header */}
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 border-b border-[#E2E8F0]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF] tracking-wide uppercase font-sans flex items-center gap-2">
                User Accounts & Role Credentials
                <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                  {displayedAccounts.length} {displayedAccounts.length === 1 ? 'User' : 'Users'}
                </span>
              </h2>
            </div>
          </div>

          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer w-fit"
          >
            <UserPlus size={13} />
            <span>+ Add New Account</span>
          </button>
        </div>

        {/* Role Tabs Bar */}
        <div className="border-b border-slate-200 bg-slate-50/70 p-3 sm:px-6 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setRoleFilter('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                roleFilter === 'all'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              All Roles ({totalCount})
            </button>
            <button
              onClick={() => setRoleFilter('admin')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                roleFilter === 'admin'
                  ? 'bg-[#0B1F3A] text-[#D4AF37] shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <RoleIcon role="admin" size={13} />
              <span>Admin ({accounts.filter((a) => a.role === 'admin').length})</span>
            </button>
            <button
              onClick={() => setRoleFilter('hr_payroll_manager')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                roleFilter === 'hr_payroll_manager'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <RoleIcon role="hr_payroll_manager" size={13} />
              <span>HR & Payroll ({accounts.filter((a) => a.role === 'hr_payroll_manager').length})</span>
            </button>
            <button
              onClick={() => setRoleFilter('branch_manager')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                roleFilter === 'branch_manager'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <RoleIcon role="branch_manager" size={13} />
              <span>Branch Manager ({accounts.filter((a) => a.role === 'branch_manager').length})</span>
            </button>
            <button
              onClick={() => setRoleFilter('credit_manager')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                roleFilter === 'credit_manager'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <RoleIcon role="credit_manager" size={13} />
              <span>Credit Manager ({accounts.filter((a) => a.role === 'credit_manager').length})</span>
            </button>
            <button
              onClick={() => setRoleFilter('collection_agent')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                roleFilter === 'collection_agent'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <RoleIcon role="collection_agent" size={13} />
              <span>Customer Relationship Officer (CRO) ({accounts.filter((a) => a.role === 'collection_agent').length})</span>
            </button>
          </div>
        </div>

        {/* Toolbar: Search and Status Filters */}
        <div className="p-4 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by username, full name, branch..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] text-xs bg-slate-50/50 hover:bg-white focus:bg-white transition-all font-medium text-[#0B1F3A]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Status Quick Filters */}
          <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === 'all' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              All Status
            </button>
            <button
              onClick={() => setStatusFilter('online')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'online' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-emerald-700'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Online ({onlineCount})
            </button>
            <button
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === 'active' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-blue-700'
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              onClick={() => setStatusFilter('on_hold')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'on_hold' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600 hover:text-amber-700'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              On Hold ({holdCount})
            </button>
          </div>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          {displayedAccounts.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#64748B] mb-3">
                <Users size={22} className="text-[#0B1F3A]" />
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A] font-sans">No matching user accounts</h3>
              <p className="text-xs text-[#64748B] max-w-sm mt-1 mb-4 font-sans">
                No user accounts match your search query or active filters.
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setRoleFilter('all');
                  setStatusFilter('all');
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-semibold text-xs transition-all border border-slate-200 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reset Filters</span>
              </button>
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse font-sans min-w-[1050px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-slate-50/70 text-[#64748B] font-bold text-[11px] uppercase tracking-wider select-none">
                  <th className="py-3.5 px-5 text-left whitespace-nowrap">User &amp; Username</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Assigned Role</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Contact Number</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Branch Location</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Online Presence</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">Created Timestamp</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {displayedAccounts.map((acc) => {
                  const roleMeta = ROLE_METADATA[acc.role] || ROLE_METADATA.branch_manager;
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* USER & USERNAME */}
                      <td className="py-4 px-5 text-left">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-2xs">
                            {acc.name.charAt(0)}
                          </div>
                          <div>
                            <div className="font-bold text-[#0B1F3A] text-xs sm:text-sm">{acc.name}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[11.5px] font-bold text-[#0B1F3A] bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                @{acc.username.replace(/^@+|@+$/g, '')}
                              </span>
                              <button
                                onClick={() => handleOpenEdit(acc)}
                                className="text-[10px] text-blue-600 hover:text-blue-800 underline font-medium cursor-pointer"
                                title="Click to edit username or password"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* ROLE */}
                      <td className="py-4 px-4 text-left">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${roleMeta.badgeClass}`}
                        >
                          <RoleIcon role={acc.role} size={13} />
                          <span>{roleMeta.label}</span>
                        </span>
                        <div className="text-[10px] text-[#64748B] mt-0.5">{roleMeta.tag}</div>
                      </td>

                      {/* CONTACT NUMBER */}
                      <td className="py-4 px-4 text-left whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${acc.phone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50/80 hover:bg-blue-100 text-[#0B1F3A] hover:text-blue-900 border border-blue-200/90 font-mono text-xs font-bold transition-all shadow-2xs group cursor-pointer"
                            title={`Click to call ${acc.name}: ${acc.phone}`}
                          >
                            <div className="w-5.5 h-5.5 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs group-hover:bg-[#0B1F3A] transition-colors">
                              <PhoneCall size={11} />
                            </div>
                            <span className="font-semibold tracking-tight">{acc.phone}</span>
                          </a>

                          <button
                            type="button"
                            onClick={(e) => handleCopyPhone(e, acc.phone)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-[#0B1F3A] border border-slate-200 transition-all cursor-pointer shadow-2xs active:scale-95"
                            title="Copy number to clipboard"
                          >
                            {copiedPhone === acc.phone ? (
                              <Check size={12} className="text-emerald-600" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* BRANCH */}
                      <td className="py-4 px-4 text-left whitespace-nowrap">
                        <div className="font-semibold text-[#0B1F3A] text-xs flex items-center gap-1.5">
                          <MapPin size={13} className="text-[#D4AF37] flex-shrink-0" />
                          <span>{acc.role === 'admin' ? 'All Branches' : acc.branchName}</span>
                        </div>
                        <div className="text-[10px] text-[#64748B] mt-0.5 font-medium">
                          {acc.role === 'admin' ? 'Organization-Wide Access' : 'Assigned Branch'}
                        </div>
                      </td>

                      {/* ONLINE PRESENCE */}
                      <td className="py-4 px-4 text-center">
                        <div className="inline-flex flex-col items-center">
                          <span
                            title="Live authentication presence (auto-updated on login & logout)"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                              acc.isOnline
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                acc.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                              }`}
                            />
                            <span>{acc.isOnline ? 'Online' : 'Offline'}</span>
                          </span>
                          <span className="text-[10px] text-[#94A3B8] mt-1 font-medium max-w-[140px] truncate">
                            {acc.lastSeen}
                          </span>
                        </div>
                      </td>

                      {/* CREATED AT */}
                      <td className="py-4 px-4 text-left">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A]">
                          <Calendar size={12} className="text-[#D4AF37] flex-shrink-0" />
                          <span>{acc.createdAt}</span>
                        </div>
                        <div className="text-[10px] text-[#64748B] flex items-center gap-1 mt-0.5">
                          <Clock size={10} />
                          <span>Registered record</span>
                        </div>
                      </td>

                      {/* STATUS (ACTIVE / ON HOLD) */}
                      <td className="py-4 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            acc.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              acc.status === 'active' ? 'bg-emerald-600' : 'bg-amber-600'
                            }`}
                          />
                          {acc.status === 'active' ? 'Active' : 'On Hold'}
                        </span>
                      </td>

                      {/* ACTIONS */}
                      <td className="py-4 px-5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Edit Username / Account */}
                          <button
                            onClick={() => handleOpenEdit(acc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-semibold border border-slate-200 cursor-pointer transition-all active:scale-95"
                            title="Edit Username & Credentials"
                          >
                            <Edit2 size={12} />
                            <span>Edit</span>
                          </button>

                          {/* Hold / Unhold Toggle */}
                          <button
                            onClick={() => handleToggleHold(acc)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-all active:scale-95 ${
                              acc.status === 'active'
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                            }`}
                            title={acc.status === 'active' ? 'Put Account On Hold' : 'Reactivate Account'}
                          >
                            {acc.status === 'active' ? (
                              <>
                                <PauseCircle size={12} />
                                <span>Hold</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle size={12} />
                                <span>Unhold</span>
                              </>
                            )}
                          </button>

                          {/* Delete Account */}
                          <button
                            onClick={() => setAccountToDelete(acc)}
                            className="inline-flex items-center gap-1 p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer transition-all active:scale-95"
                            title="Delete Account"
                          >
                            <Trash2 size={14} />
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
      </div>

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 1: CREATE ACCOUNT                          */}
      {/* ════════════════════════════════════════════════ */}
      <AnimatePresence>
        {showCreateModal && (
          <div
            onClick={() => {
              if (!isCreating) setShowCreateModal(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl border border-[#E2E8F0] w-[min(94vw,560px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider font-sans">
                    Create User Account
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => {
                    if (!isCreating) setShowCreateModal(false);
                  }}
                  className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <form onSubmit={handleCreateSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs font-sans">
                {/* Role Selection */}
                <div>
                  <label className="block font-semibold text-[#0B1F3A] uppercase mb-1.5">
                    Assign Role *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {assignableRoles.map((r) => {
                      const meta = ROLE_METADATA[r];
                      const isSelected = createForm.role === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setCreateForm({ ...createForm, role: r })}
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                            isSelected
                              ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white shadow-sm'
                              : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-bold text-xs">
                            <RoleIcon role={r} size={13} className={isSelected ? 'text-white' : undefined} />
                            <span>{meta.label}</span>
                          </div>
                          <div className={`text-[10px] mt-0.5 truncate ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                            {meta.tag}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Full Name & Username */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.name}
                      onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                      placeholder="e.g. Ramesh Kumar"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-medium"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Username *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">@</span>
                      <input
                        type="text"
                        required
                        value={createForm.username}
                        onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                        placeholder="ramesh.kumar"
                        className="w-full pl-7 pr-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-mono font-semibold"
                      />
                    </div>
                  </div>
                </div>

                {/* Password & Branch */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showCreatePassword ? 'text' : 'password'}
                        required
                        value={createForm.password}
                        onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                        placeholder="Enter password..."
                        className="w-full px-3.5 pr-9 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePassword(!showCreatePassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                      >
                        {showCreatePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Branch Assignment *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        list="account-branch-options"
                        required
                        value={createForm.branchName}
                        onChange={(e) => setCreateForm({ ...createForm, branchName: e.target.value })}
                        placeholder="Select or type branch..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-medium"
                      />
                      <datalist id="account-branch-options">
                        {branches.map((b) => (
                          <option key={b} value={b} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* Phone & Email (Optional) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="+91 98401 00000"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="user@goldenleaf.finance"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                    />
                  </div>
                </div>

                {/* Initial Status & Presence */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Initial Status
                    </label>
                    <select
                      value={createForm.status}
                      onChange={(e) => setCreateForm({ ...createForm, status: e.target.value as 'active' | 'on_hold' })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white cursor-pointer"
                    >
                      <option value="active">Active (Can log in)</option>
                      <option value="on_hold">On Hold (Access restricted)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Initial Presence
                    </label>
                    <div className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs min-h-[40px] bg-slate-50 text-slate-600 flex items-center gap-2 font-medium">
                      <span className="w-2 h-2 rounded-full bg-slate-400 flex-shrink-0" />
                      <span>Offline (Auto-updates on login/logout)</span>
                    </div>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isCreating}
                    onClick={() => {
                      if (!isCreating) setShowCreateModal(false);
                    }}
                    className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-semibold border border-slate-200 cursor-pointer min-h-[40px] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreating}
                    className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-[#0B1F3A] to-[#15345E] text-white font-bold shadow-sm border border-[#D4AF37]/50 cursor-pointer min-h-[40px] active:scale-95 inline-flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Creating Account...</span>
                      </>
                    ) : (
                      <span>Create User Account</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 2: EDIT ACCOUNT & USERNAME                 */}
      {/* ════════════════════════════════════════════════ */}
      <AnimatePresence>
        {editingAccount && (
          <div
            onClick={() => {
              if (!isSavingEdit) setEditingAccount(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl border border-[#E2E8F0] w-[min(94vw,520px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
            >
              <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider font-sans">
                    Edit Account & Username
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => {
                    if (!isSavingEdit) setEditingAccount(null);
                  }}
                  className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs font-sans">
                {/* Username Input (Primary feature requested) */}
                <div className="p-3.5 bg-amber-50/80 rounded-xl border border-amber-200">
                  <label className="block font-bold text-amber-900 uppercase mb-1">
                    Username * (Login Identifier)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-700 font-mono text-xs font-bold">@</span>
                    <input
                      type="text"
                      required
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      className="w-full pl-7 pr-3.5 py-2.5 rounded-xl border border-amber-300 focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-mono font-bold text-[#0B1F3A]"
                    />
                  </div>
                  <span className="text-[10px] text-amber-700 mt-1 block">
                    User will log into the system using this exact username.
                  </span>
                </div>

                {/* Full Name & Role */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-medium"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Role *
                    </label>
                    <select
                      value={editForm.role}
                      disabled={editingAccount.role === 'admin'}
                      onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRoleType })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white cursor-pointer font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_METADATA[r].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Password Reset (Optional) */}
                <div>
                  <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                    Password / Reset Password
                  </label>
                  <div className="relative">
                    <input
                      type={showEditPassword ? 'text' : 'password'}
                      value={editForm.password}
                      onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                      placeholder="Enter new password to reset..."
                      className="w-full px-3.5 pr-9 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword(!showEditPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    >
                      {showEditPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                {/* Branch Location */}
                <div>
                  <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                    {editForm.role === 'admin' ? 'Organization Scope' : 'Branch Assignment *'}
                  </label>
                  <input
                    type="text"
                    list="edit-account-branch-options"
                    required={editForm.role !== 'admin'}
                    disabled={editForm.role === 'admin' || editingAccount.role === 'admin'}
                    value={editForm.role === 'admin' || editingAccount.role === 'admin' ? 'All Branches' : editForm.branchName}
                    onChange={(e) => setEditForm({ ...editForm, branchName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                  />
                  <datalist id="edit-account-branch-options">
                    {branches.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>

                {/* Phone & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={editForm.phone}
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#0B1F3A] uppercase mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#D4AF37] text-xs min-h-[40px] bg-white"
                    />
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isSavingEdit}
                    onClick={() => {
                      if (!isSavingEdit) setEditingAccount(null);
                    }}
                    className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-semibold border border-slate-200 cursor-pointer min-h-[40px] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="py-2.5 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#132F58] text-white font-bold shadow-sm border border-[#D4AF37]/50 cursor-pointer min-h-[40px] inline-flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {isSavingEdit ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <span>Save Changes</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 3: DELETE / REMOVE CONFIRMATION            */}
      {/* ════════════════════════════════════════════════ */}
      <AnimatePresence>
        {accountToDelete && (
          <div
            onClick={() => setAccountToDelete(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl border border-[#E2E8F0] w-[min(94vw,440px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
            >
              <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider font-sans !text-white">
                    Delete User Account
                  </h3>
                </div>
                <button
                  onClick={() => setAccountToDelete(null)}
                  className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4 text-xs font-sans">
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                  <AlertTriangle size={20} className="flex-shrink-0 text-rose-600 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-rose-900">
                      Permanently remove this account?
                    </p>
                    <p className="mt-1 text-rose-700 leading-relaxed text-xs">
                      Deleting <strong>@{accountToDelete.username.replace(/^@+|@+$/g, '')}</strong> ({accountToDelete.name}) will revoke all access privileges permanently.
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-200 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Username:</span>
                    <span className="font-bold text-[#0B1F3A] font-mono">@{accountToDelete.username.replace(/^@+|@+$/g, '')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Role:</span>
                    <span className="font-semibold text-slate-700">{ROLE_METADATA[accountToDelete.role]?.label}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Created On:</span>
                    <span className="font-semibold text-slate-700">{accountToDelete.createdAt}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setAccountToDelete(null)}
                    className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-semibold border border-slate-200 cursor-pointer flex-1"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm cursor-pointer flex-1"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default RolesPermissionsPage;
