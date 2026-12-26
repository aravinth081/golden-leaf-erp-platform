// ──────────────────────────────────────────────────
// Golden Leaf Finance — Branch Manager Daily Closing
// PDF-Strict • Production-Ready • Data-Driven • SaaS-Level
// Source of Truth: Finance Collection & Loan Management System PDF
// Responsibilities: Daily Closing, Branch-Aware, Real Collections Data
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, Navigate } from 'react-router-dom';
import {
  Home, ChevronRight,
  Building, ChevronDown, Calendar, Wallet, AlertTriangle,
  CheckCircle2, Clock, ShieldCheck, FileText, X,
  Check, Layers, Info, RotateCcw
} from 'lucide-react';
import { useUIStore, useAuthStore } from '../../store';
import { canSwitchAllBranches, normalizeUserRole, ROLE_LABELS } from '../../types';
import { assertDailyClosingAccessForRole, isDailyClosingEnabledForRole } from '../../utils/featureFlags';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import { normalizeBranchId, matchBranchId } from '../../services/creditManagerService';
import {
  getMonitoredCollections,
  refreshMonitoringDataFromCloud,
  type MonitoredCollection,
} from '../../services/monitoringDataService';
import { saveDailyBranchEODSnapshot } from '../../services/dailyBranchEodService';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

// ─── Local Storage Keys ───
const DAILY_CLOSING_STORAGE_KEY = 'glf_daily_closings';
const AUDIT_STORAGE_KEY = 'glf_bm_approval_audit_log';

// ─── Types ───
export interface DailyClosingRecord {
  closingId: string;
  branchId: string;
  branchName: string;
  closingDate: string; // YYYY-MM-DD
  status: 'OPEN FOR CLOSING' | 'CONFIRMED';
  totalCollections: number;
  totalPending: number;
  totalDisbursements: number | null; // null indicates N/A (no disbursement data source)
  collectionCount: number;
  pendingCount: number;
  confirmedBy: {
    userId: string;
    userName: string;
    role: string;
  };
  confirmedAt: string;
}

interface BMAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: 'DAILY_CLOSING_CONFIRMED' | 'approve' | 'reject';
  entity: string;
  entityId: string;
  details: string;
  branch: string;
  changes: { field: string; oldVal: string; newVal: string }[];
}

// ─── Helper Functions ───
let isDailyClosingCloudSynced = false;

function getStoredDailyClosings(): DailyClosingRecord[] {
  if (!isDailyClosingCloudSynced && isSupabaseConfigured() && supabase) {
    isDailyClosingCloudSynced = true;
    void (async () => {
      try {
        const { data: rows, error } = await supabase!
          .from('documents')
          .select('data')
          .eq('collection', 'daily_closings')
          .eq('is_deleted', false);
        if (!error && Array.isArray(rows) && rows.length > 0) {
          const cloudRecords = rows.map((r: any) => r.data).filter(Boolean);
          try {
            localStorage.setItem(DAILY_CLOSING_STORAGE_KEY, JSON.stringify(cloudRecords));
          } catch {}
          window.dispatchEvent(new CustomEvent('glf-daily-closing-synced'));
        }
      } catch (e) {
        console.warn('[Supabase] Daily closing cloud fetch warning:', e);
      }
    })();
  }

  try {
    const raw = localStorage.getItem(DAILY_CLOSING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Failed to load daily closings:', e);
  }
  return [];
}

function saveDailyClosingRecord(record: DailyClosingRecord): void {
  try {
    const existing = getStoredDailyClosings();
    const filtered = existing.filter(
      (r) => !(r.branchId === record.branchId && r.closingDate === record.closingDate)
    );
    filtered.unshift(record);
    localStorage.setItem(DAILY_CLOSING_STORAGE_KEY, JSON.stringify(filtered));
    window.dispatchEvent(new CustomEvent('glf-daily-closing-updated', { detail: record }));
    try {
      saveDailyBranchEODSnapshot(record.closingDate);
    } catch {}
  } catch (e) {
    console.error('Failed to save daily closing record:', e);
  }

  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert({
        collection: 'daily_closings',
        id: `dc_${record.branchId}_${record.closingDate}`,
        data: record,
        is_deleted: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).then(({ error }) => {
        if (error) console.warn('[Supabase] Daily closing sync error:', error);
      }, (e: unknown) => console.warn('[Supabase] Daily closing sync failed:', e));
  }
}

function addDailyClosingAuditLog(entry: {
  branchId: string;
  branchName: string;
  closingDate: string;
  actor: string;
  userId: string;
  role: string;
  totalCollections: number;
  totalPending: number;
}): void {
  try {
    const existing: BMAuditEntry[] = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || '[]');
    const newEntry: BMAuditEntry = {
      id: `BM-DC-${Date.now()}`,
      timestamp: new Date().toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true,
      }),
      actor: entry.actor,
      role: entry.role,
      action: 'DAILY_CLOSING_CONFIRMED',
      entity: 'DAILY_CLOSING',
      entityId: `${entry.branchId}-${entry.closingDate}`,
      branch: `${entry.branchName} (${entry.branchId})`,
      details: `Daily closing confirmed for ${entry.branchName} (${entry.branchId}) for ${entry.closingDate}. Total Collections: ₹${entry.totalCollections.toLocaleString('en-IN')}, Pending Collection: ₹${entry.totalPending.toLocaleString('en-IN')}.`,
      changes: [
        { field: 'status', oldVal: 'OPEN FOR CLOSING', newVal: 'CONFIRMED' },
        { field: 'confirmedBy', oldVal: 'None', newVal: `${entry.actor} (${entry.userId})` },
      ],
    };
    existing.unshift(newEntry);
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(existing.slice(0, 200)));
  } catch (e) {
    console.warn('Failed to write daily closing audit entry:', e);
  }
}

export const DailyClosingPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = currentUser?.customClaims?.role || (currentUser as any)?.role;
  if (!isDailyClosingEnabledForRole(rawRole)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <DailyClosingPageInner />;
};

const DailyClosingPageInner: React.FC = () => {
  const { addToast, selectedBranchId, setSelectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const userBranchClaim = currentUser?.customClaims?.branchId || (currentUser as any)?.branchId;
  const userBranchNameClaim = currentUser?.customClaims?.branchName || (currentUser as any)?.branchName;
  const userRole = (currentUser?.customClaims?.role || (currentUser as any)?.role || 'branch_manager').toString().toLowerCase();
  const isBranchScoped = !canSwitchAllBranches(userRole);
  const isAdminVerificationOnly =
    userRole === 'admin' || userRole === 'super_admin' || userRole === 'area_manager';

  // Load all system branches
  const branches = useMemo(() => getStoredBranches(), []);

  // Determine active branch selection
  const [activeBranchId, setActiveBranchId] = useState<string>(() => {
    if (isBranchScoped) {
      const claim = userBranchClaim || userBranchNameClaim;
      if (claim) {
        const matched = branches.find(
          (b) => matchBranchId(claim, b.id) || matchBranchId(claim, b.name) || matchBranchId(claim, b.code)
        );
        if (matched) return matched.id;
        return claim;
      }
      const gobi = branches.find((b) => b.name.toLowerCase().includes('gobi') || (b.code && b.code.toLowerCase().includes('6805')));
      if (gobi) return gobi.id;
    }
    if (selectedBranchId) return selectedBranchId;
    if (userBranchClaim) {
      const matched = branches.find(
        (b) => matchBranchId(userBranchClaim, b.id) || matchBranchId(userBranchClaim, b.name) || matchBranchId(userBranchClaim, b.code)
      );
      if (matched) return matched.id;
      return userBranchClaim;
    }
    return branches[0]?.id || 'BR-01';
  });

  // Keep in sync when global selectedBranchId or active claim changes
  useEffect(() => {
    if (!isBranchScoped && selectedBranchId && selectedBranchId !== activeBranchId) {
      setActiveBranchId(selectedBranchId);
    } else if (!isBranchScoped && !selectedBranchId && userBranchClaim && userBranchClaim !== activeBranchId) {
      setActiveBranchId(userBranchClaim);
    }
  }, [selectedBranchId, userBranchClaim, isBranchScoped, activeBranchId]);

  // Find active branch details
  const activeBranch = useMemo(() => {
    return (
      branches.find((b) => b.id === activeBranchId) ||
      branches[0] || {
        id: activeBranchId,
        name: 'Main Branch - Anna Nagar',
        code: 'BR-01',
        city: 'Chennai',
      }
    );
  }, [branches, activeBranchId]);

  // System Date / Closing Date state (YYYY-MM-DD)
  const todayDateStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [closingDate, setClosingDate] = useState<string>(todayDateStr);

  // Trigger state for real-time reactivity
  const [refreshKey, setRefreshKey] = useState(0);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Branch Switcher dropdown state
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const [focusedBranchIndex, setFocusedBranchIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const listboxContainerRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Force live cloud refresh on mount & listen for external collection/closing updates
  useEffect(() => {
    void refreshMonitoringDataFromCloud(true);
    const handleUpdate = () => setRefreshKey((k) => k + 1);
    window.addEventListener('glf-collections-updated', handleUpdate);
    window.addEventListener('glf-loans-updated', handleUpdate);
    window.addEventListener('glf-collection-groups-updated', handleUpdate);
    window.addEventListener('glf-daily-closing-updated', handleUpdate);
    window.addEventListener('glf-daily-closing-synced', handleUpdate);
    return () => {
      window.removeEventListener('glf-collections-updated', handleUpdate);
      window.removeEventListener('glf-loans-updated', handleUpdate);
      window.removeEventListener('glf-collection-groups-updated', handleUpdate);
      window.removeEventListener('glf-daily-closing-updated', handleUpdate);
      window.removeEventListener('glf-daily-closing-synced', handleUpdate);
    };
  }, []);

  // Fetch actual collection records for the active branch
  const branchCollections = useMemo(() => {
    // getMonitoredCollections filters by branchId and category
    return getMonitoredCollections(activeBranch.id, 'all');
  }, [activeBranch.id, refreshKey]);

  // Filter collections for the selected closing date
  const filteredCollections = useMemo(() => {
    return branchCollections.filter((c) => {
      if (closingDate === todayDateStr) {
        return c.date === 'Today' || c.date === todayDateStr;
      }
      return c.date === closingDate;
    });
  }, [branchCollections, closingDate, todayDateStr]);

  // Calculate actual TOTAL COLLECTIONS from valid finalized/recorded collections
  const totalCollections = useMemo(() => {
    return filteredCollections
      .filter((c) => c.status === 'collected' || c.status === 'partial' || c.status === 'advance')
      .reduce((sum, c) => sum + (Number(c.collectedAmount) || 0), 0);
  }, [filteredCollections]);

  // Count of valid collection transactions
  const collectionTransactionsCount = useMemo(() => {
    return filteredCollections.filter(
      (c) => (c.status === 'collected' || c.status === 'partial' || c.status === 'advance') && c.collectedAmount > 0
    ).length;
  }, [filteredCollections]);

  // Calculate actual PENDING COLLECTION from actual pending/NC records
  const totalPending = useMemo(() => {
    return filteredCollections
      .filter((c) => c.status === 'nc' || c.status === 'pending' || c.status === 'delayed' || (c.pendingAmount && c.pendingAmount > 0))
      .reduce((sum, c) => sum + (Number(c.pendingAmount) || 0), 0);
  }, [filteredCollections]);

  // Count of pending/delayed/NC items
  const pendingCount = useMemo(() => {
    return filteredCollections.filter(
      (c) => c.status === 'nc' || c.status === 'pending' || c.status === 'delayed' || (c.pendingAmount && c.pendingAmount > 0)
    ).length;
  }, [filteredCollections]);

  // Check stored Daily Closing status for active branch & closing date
  const existingClosingRecord = useMemo(() => {
    const all = getStoredDailyClosings();
    return all.find((r) => r.branchId === activeBranch.id && r.closingDate === closingDate) || null;
  }, [activeBranch.id, closingDate, refreshKey]);

  const isConfirmed = existingClosingRecord?.status === 'CONFIRMED';

  // Handle branch change
  const handleSelectBranch = useCallback((branch: DetailedBranch) => {
    setActiveBranchId(branch.id);
    useAuthStore.getState().switchActiveBranch(branch.id, branch.name);
    setBranchDropdownOpen(false);
    setFocusedBranchIndex(-1);
    triggerButtonRef.current?.focus();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setBranchDropdownOpen(false);
        setFocusedBranchIndex(-1);
      }
    };
    if (branchDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [branchDropdownOpen]);

  // Keyboard navigation for branch switcher
  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setBranchDropdownOpen(true);
      setFocusedBranchIndex(0);
      if (listboxContainerRef.current) {
        listboxContainerRef.current.scrollTop = 0;
      }
    } else if (e.key === 'Escape') {
      setBranchDropdownOpen(false);
    }
  };

  const handleDropdownKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setBranchDropdownOpen(false);
      setFocusedBranchIndex(-1);
      triggerButtonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedBranchIndex((prev) => (prev < branches.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedBranchIndex((prev) => (prev > 0 ? prev - 1 : branches.length - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusedBranchIndex(0);
      if (listboxContainerRef.current) {
        listboxContainerRef.current.scrollTop = 0;
      }
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocusedBranchIndex(branches.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (focusedBranchIndex >= 0 && focusedBranchIndex < branches.length) {
        handleSelectBranch(branches[focusedBranchIndex]);
      }
    }
  };

  // When opening dropdown, always start at the 1st branch (index 0) and scroll to top
  useEffect(() => {
    if (branchDropdownOpen) {
      setFocusedBranchIndex(0);
      if (listboxContainerRef.current) {
        listboxContainerRef.current.scrollTop = 0;
      }
    } else {
      setFocusedBranchIndex(-1);
    }
  }, [branchDropdownOpen]);

  useEffect(() => {
    if (branchDropdownOpen && focusedBranchIndex >= 0 && optionRefs.current[focusedBranchIndex]) {
      optionRefs.current[focusedBranchIndex]?.focus({ preventScroll: true });
    }
  }, [focusedBranchIndex, branchDropdownOpen]);

  // Confirm Daily Closing Handler
  const handleConfirmClosing = useCallback(() => {
    if (isConfirmed) {
      addToast({
        type: 'warning',
        title: 'Already Confirmed',
        message: `This branch has already been confirmed for ${closingDate}. Duplicate closings are prohibited.`,
      });
      setShowConfirmModal(false);
      return;
    }

    assertDailyClosingAccessForRole(userRole, 'Confirm Daily Closing');
    const actorName = currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Authorized Officer';
    const actorId = currentUser?.uid || 'BM-AUTH';
    const actorRole = ROLE_LABELS[normalizeUserRole(userRole)] || 'Branch Manager';

    const newRecord: DailyClosingRecord = {
      closingId: `DC-${activeBranch.id}-${closingDate}-${Date.now()}`,
      branchId: activeBranch.id,
      branchName: activeBranch.name,
      closingDate,
      status: 'CONFIRMED',
      totalCollections,
      totalPending,
      totalDisbursements: null, // N/A (no disbursement source)
      collectionCount: collectionTransactionsCount,
      pendingCount,
      confirmedBy: {
        userId: actorId,
        userName: actorName,
        role: actorRole,
      },
      confirmedAt: new Date().toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
      }),
    };

    // 1. Save closing record
    saveDailyClosingRecord(newRecord);

    // 2. Write audit log entry
    addDailyClosingAuditLog({
      branchId: activeBranch.id,
      branchName: activeBranch.name,
      closingDate,
      actor: actorName,
      userId: actorId,
      role: actorRole,
      totalCollections,
      totalPending,
    });

    // 3. UI feedback
    setRefreshKey((k) => k + 1);
    setShowConfirmModal(false);

    addToast({
      type: 'success',
      title: 'Daily Closing Confirmed',
      message: `Daily closing confirmed successfully for ${activeBranch.name} (${closingDate}). Total Collections: ₹${totalCollections.toLocaleString('en-IN')}`,
    });
  }, [
    isConfirmed, activeBranch, closingDate, totalCollections, totalPending,
    collectionTransactionsCount, pendingCount, currentUser, addToast
  ]);

  // Formatted display date
  const displayFormattedDate = useMemo(() => {
    try {
      const parts = closingDate.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      }
    } catch {
      // fallback
    }
    return closingDate;
  }, [closingDate]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full space-y-6 font-body pb-16 text-[#0B1F3A]"
    >
      {/* ────────────────────────────────────────────────────────── */}
      {/* 1. BREADCRUMB & OPEN-CANVAS EXECUTIVE HEADER               */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="space-y-3 relative z-30">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
          <Link
            to="/dashboard"
            className="inline-flex items-center hover:text-[#0B1F3A] transition-colors"
            aria-label="Dashboard Home"
          >
            <Home size={12.5} />
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <span>Collections</span>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">Daily Closing</span>
        </nav>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Title, Status Pill & Subtitle */}
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                  Daily Branch Closing
                </h1>
                {isConfirmed ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10.5px] font-semibold whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    CONFIRMED
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-[10.5px] font-semibold whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    Open for Closing
                  </span>
                )}
              </div>
              <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed">
                Review and confirm daily branch collection operations
              </p>
            </div>
          </div>

          {/* Right: Active Branch Selector + Closing Date Picker */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0 self-start lg:self-auto">
            {isBranchScoped ? (
              <div className="h-10 px-3.5 rounded-xl bg-white border border-slate-200/90 text-[#0B1F3A] text-xs font-semibold shadow-2xs inline-flex items-center gap-2">
                <Building size={14} className="text-[#9A7209] shrink-0" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-bold truncate max-w-[200px] sm:max-w-none">
                  {activeBranch?.name || userBranchNameClaim || 'Assigned Branch'}
                </span>
                <span className="font-manrope text-[11px] font-bold text-slate-500 tabular-nums shrink-0">
                  ({activeBranch?.code || activeBranch?.id || userBranchClaim})
                </span>
              </div>
            ) : (
              <div className="relative z-40" ref={dropdownRef}>
                <button
                  ref={triggerButtonRef}
                  type="button"
                  onClick={() => setBranchDropdownOpen((prev) => !prev)}
                  onKeyDown={handleTriggerKeyDown}
                  aria-haspopup="listbox"
                  aria-expanded={branchDropdownOpen}
                  aria-label={`Select branch. Currently selected: ${activeBranch.name}`}
                  className="h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-[#D4AF37]/60 text-[#0B1F3A] text-xs font-semibold shadow-2xs inline-flex items-center justify-between gap-2 transition-all focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Building size={14} className="text-[#9A7209] shrink-0" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="font-bold truncate">{activeBranch.name}</span>
                    <span className="font-manrope text-[11px] font-bold text-slate-500 tabular-nums shrink-0">
                      ({activeBranch.code || activeBranch.id})
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    className={`text-slate-400 transition-transform duration-200 shrink-0 ${
                      branchDropdownOpen ? 'rotate-180 text-[#0B1F3A]' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {branchDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      className="absolute right-0 top-full mt-2 w-[min(92vw,360px)] bg-white rounded-2xl shadow-[0_16px_40px_rgba(11,31,58,0.16)] border border-slate-200/90 z-[100] p-2 ring-1 ring-black/5"
                    >
                      {/* Dropdown Header */}
                      <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <Building size={14} className="text-[#9A7209]" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                            Select Operating Branch
                          </span>
                        </div>
                        <span className="text-[10.5px] font-manrope font-bold text-[#0B1F3A] bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200/80 tabular-nums">
                          {branches.length} Branches
                        </span>
                      </div>

                      {/* Navigation hint */}
                      <div className="px-3.5 py-1 text-[10px] text-slate-400 flex items-center justify-between border-b border-slate-50 mb-1 font-mono">
                        <span>↑ / ↓ Navigate</span>
                        <span>↵ Select</span>
                        <span>Esc Close</span>
                      </div>

                      {/* Branch Options List */}
                      <div
                        ref={listboxContainerRef}
                        role="listbox"
                        tabIndex={-1}
                        aria-label="Operating Branches"
                        onKeyDown={handleDropdownKeyDown}
                        className="max-h-72 overflow-y-auto p-0.5 space-y-1 custom-scrollbar focus:outline-none"
                      >
                        {branches.map((b, idx) => {
                          const isSelected = b.id === activeBranch.id;
                          const isFocused = idx === focusedBranchIndex;
                          return (
                            <button
                              key={b.id}
                              ref={(el) => {
                                optionRefs.current[idx] = el;
                              }}
                              role="option"
                              aria-selected={isSelected}
                              type="button"
                              onClick={() => handleSelectBranch(b)}
                              onMouseEnter={() => setFocusedBranchIndex(idx)}
                              className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center justify-between transition-all cursor-pointer outline-none ${
                                isFocused
                                  ? isSelected
                                    ? 'bg-[#FAF8F3] text-[#0B1F3A] font-bold border border-[#E6D5A7] ring-2 ring-[#D4AF37]'
                                    : 'bg-slate-100 text-[#0B1F3A] ring-2 ring-[#D4AF37]/70 font-semibold'
                                  : isSelected
                                    ? 'bg-[#FAF8F3] text-[#0B1F3A] font-bold border border-[#E6D5A7]'
                                    : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex flex-col truncate pr-2">
                                <span
                                  className={`text-xs truncate ${
                                    isSelected ? 'font-bold text-[#0B1F3A]' : 'font-semibold text-slate-800'
                                  }`}
                                >
                                  {b.name}
                                </span>
                                <span className="text-[10px] text-slate-400 font-manrope tabular-nums mt-0.5">
                                  {b.code || b.id} • {b.city || 'Tamil Nadu'}
                                </span>
                              </div>
                              {isSelected && (
                                <div className="w-5 h-5 rounded-full bg-[#0B1F3A] flex items-center justify-center text-[#D4AF37] shrink-0 shadow-2xs">
                                  <Check size={12} strokeWidth={2.5} />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Closing Date Selector */}
            <div className="relative inline-flex items-center">
              <Calendar size={14} className="text-[#9A7209] absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                aria-label="Select Closing Date"
                className="h-10 pl-9 pr-3 rounded-xl bg-white hover:border-[#D4AF37]/60 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 border border-slate-200/90 text-[#0B1F3A] text-xs font-manrope font-semibold tabular-nums shadow-2xs transition-all focus:outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 2. TODAY'S CLOSING SUMMARY (STANDARDIZED 3-CARD KPI STRIP) */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers size={15} className="text-[#9A7209]" />
            <h2 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-[0.07em]">
              Today&apos;s Closing Summary
            </h2>
          </div>
          <span className="px-3 py-1 rounded-full bg-white border border-slate-200/90 text-[11px] font-medium text-slate-600 shadow-2xs">
            {activeBranch.name} •{' '}
            <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">{displayFormattedDate}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: TOTAL COLLECTIONS */}
          <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
            <div className="h-8 flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
                Total Collections
              </span>
              <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
                <Wallet size={16} />
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
                ₹{totalCollections.toLocaleString('en-IN')}
              </span>
              <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
                {filteredCollections.length === 0
                  ? 'No Receipts'
                  : `${collectionTransactionsCount} ${collectionTransactionsCount === 1 ? 'Receipt' : 'Receipts'}`}
              </span>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">
                {filteredCollections.length === 0
                  ? 'No collection transactions recorded for this branch and date'
                  : `Actual recorded receipts (${collectionTransactionsCount} transactions)`}
              </span>
            </div>
          </div>

          {/* Card 2: PENDING COLLECTION */}
          <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
            <div className="h-8 flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
                Pending Collection
              </span>
              <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
                <AlertTriangle size={16} />
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
                ₹{totalPending.toLocaleString('en-IN')}
              </span>
              <span className="text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
                {filteredCollections.length === 0 ? 'Clear' : `${pendingCount} Accounts`}
              </span>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span className="truncate">
                {filteredCollections.length === 0
                  ? 'No pending dues for this branch and date'
                  : `Non-Collection (NC) / Delay (${pendingCount} accounts)`}
              </span>
            </div>
          </div>

          {/* Card 3: TOTAL DISBURSEMENTS (Strictly PDF-Compliant: N/A without fabrication) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
            <div className="h-8 flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
                Total Disbursements
              </span>
              <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 border border-slate-200/80 flex items-center justify-center shrink-0">
                <FileText size={16} />
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-slate-500">
                N/A
              </span>
              <span className="text-[10.5px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
                Not Recorded
              </span>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
              <span className="truncate">No disbursement records for this date</span>
            </div>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 3. CLOSING STATUS & AUTHORIZATION (TWO-TIER CARD)          */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-3.5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={16} className="text-[#D4AF37]" />
            <h3 className="font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-white">
              Closing Status &amp; Authorization
            </h3>
          </div>

          <div>
            {isConfirmed ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-manrope font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                <CheckCircle2 size={13} />
                CONFIRMED
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-manrope font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">
                <Clock size={13} />
                OPEN FOR CLOSING
              </span>
            )}
          </div>
        </div>

        <div className="bg-[#FAF8F3]/55 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200/80 text-xs">
          <div className="px-5 py-4 space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Branch Scope
            </span>
            <span className="font-jakarta font-bold text-[#0B1F3A] text-sm block">{activeBranch.name}</span>
            <span className="text-[11px] text-slate-500 font-manrope font-semibold tabular-nums block">
              {activeBranch.code || activeBranch.id}
            </span>
          </div>

          <div className="px-5 py-4 space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Business Date
            </span>
            <span className="font-jakarta font-bold text-[#0B1F3A] text-sm block">{displayFormattedDate}</span>
            <span className="text-[11px] text-slate-500 font-manrope font-semibold tabular-nums block">
              {closingDate}
            </span>
          </div>

          <div className="px-5 py-4 space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Closing State
            </span>
            <span
              className={`font-manrope font-extrabold text-sm block ${
                isConfirmed ? 'text-emerald-700' : 'text-[#9A7209]'
              }`}
            >
              {isConfirmed ? 'CONFIRMED' : 'OPEN FOR CLOSING'}
            </span>
            <span className="text-[11px] text-slate-500 block">
              {isConfirmed ? 'Day operations confirmed & sealed' : 'Day is available for review'}
            </span>
          </div>

          <div className="px-5 py-4 space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Closing Authority
            </span>
            {isConfirmed && existingClosingRecord ? (
              <>
                <span className="font-jakarta font-bold text-[#0B1F3A] text-sm capitalize block truncate">
                  {existingClosingRecord.confirmedBy.userName}
                </span>
                <span className="text-[11px] text-slate-500 font-manrope tabular-nums block">
                  Confirmed: {existingClosingRecord.confirmedAt}
                </span>
              </>
            ) : (
              <>
                <span className="font-jakarta font-bold text-[#0B1F3A] text-sm capitalize block truncate">
                  {currentUser?.displayName || currentUser?.email || 'Authorized Officer'}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Role: {ROLE_LABELS[normalizeUserRole(userRole)] || 'Branch Manager'}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 4. TODAY'S COLLECTION RECORDS                              */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-3.5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText size={16} className="text-[#D4AF37]" />
            <div>
              <h3 className="font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-white">
                Today&apos;s Collection Records
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Actual collection records for {activeBranch.name} ({displayFormattedDate})
              </p>
            </div>
          </div>

          <span className="text-xs font-manrope font-semibold px-3 py-1.5 rounded-xl bg-white/10 text-slate-200 border border-white/15 tabular-nums self-start sm:self-auto">
            {filteredCollections.length} {filteredCollections.length === 1 ? 'Record' : 'Records'}
          </span>
        </div>

        {filteredCollections.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center mx-auto">
              <FileText size={20} />
            </div>
            <div className="font-display font-semibold text-sm text-[#0B1F3A]">
              No collection records found
            </div>
            <div className="text-xs text-slate-500 max-w-sm mx-auto">
              No collection transactions recorded for this branch and date.
            </div>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden sm:block overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <table className="w-full text-left text-xs font-body border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[#7A5A0B] font-bold uppercase tracking-[0.07em] text-[10.5px] select-none">
                    <th className="py-3 px-4 pl-6 whitespace-nowrap">Receipt / Record ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Customer</th>
                    <th className="py-3 px-4 whitespace-nowrap">Loan / Group</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Collected (₹)</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Pending (₹)</th>
                    <th className="py-3 px-4 pr-6 text-center whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCollections.map((col, idx) => {
                    const isAdvance = col.status === 'advance';
                    const isCollected = col.status === 'collected';
                    const isPartial = col.status === 'partial';
                    const isDelayed = col.status === 'delayed';

                    return (
                      <tr
                        key={col.id}
                        className={`hover:bg-[#FAF8F3]/60 transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-4 pl-6 font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          {col.receiptNumber || col.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-jakarta font-bold text-[#0B1F3A] capitalize">{col.customerName}</div>
                          <div className="text-[11px] text-slate-500 font-manrope tabular-nums">{col.customerId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-manrope font-bold text-[#0B1F3A] tabular-nums">{col.loanId}</div>
                          <div className="text-[11px] text-slate-500">{col.groupName || col.groupId || '—'}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-manrope font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                          {col.collectedAmount ? `₹${col.collectedAmount.toLocaleString('en-IN')}` : ''}
                        </td>
                        <td className="py-3.5 px-4 text-right font-manrope font-bold text-[#9A7209] tabular-nums whitespace-nowrap">
                          {col.pendingAmount ? `₹${col.pendingAmount.toLocaleString('en-IN')}` : ''}
                        </td>
                        <td className="py-3.5 px-4 pr-6 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full uppercase tracking-wide ${
                              isCollected
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                : isAdvance
                                  ? 'bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]'
                                  : isPartial
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                                    : isDelayed
                                      ? 'bg-orange-50 text-orange-700 border border-orange-200/80'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                            }`}
                          >
                            {col.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Cards (No horizontal scroll) */}
            <div className="sm:hidden p-4 space-y-3">
              {filteredCollections.map((col) => {
                const isAdvance = col.status === 'advance';
                const isCollected = col.status === 'collected';
                const isPartial = col.status === 'partial';
                const isDelayed = col.status === 'delayed';

                return (
                  <div
                    key={col.id}
                    className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-2.5 text-xs font-body"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-jakarta font-bold text-[#0B1F3A] text-sm capitalize">
                          {col.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-manrope tabular-nums">
                          ID: {col.customerId} • {col.loanId}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide shrink-0 ${
                          isCollected
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                            : isAdvance
                              ? 'bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]'
                              : isPartial
                                ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                                : isDelayed
                                  ? 'bg-orange-50 text-orange-700 border border-orange-200/80'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                        }`}
                      >
                        {col.status}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600">
                      Group: <strong>{col.groupName || col.groupId || '—'}</strong>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60 font-manrope tabular-nums">
                      <div>
                        <span className="text-[10px] text-slate-400 block uppercase">Collected</span>
                        <span className="font-bold text-emerald-700 text-sm">
                          {col.collectedAmount ? `₹${col.collectedAmount.toLocaleString('en-IN')}` : ''}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 block uppercase">Pending</span>
                        <span className="font-bold text-[#9A7209] text-sm">
                          {col.pendingAmount ? `₹${col.pendingAmount.toLocaleString('en-IN')}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="text-[10.5px] text-slate-400 font-manrope tabular-nums pt-0.5">
                      Receipt: {col.receiptNumber || col.id}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 5. CLOSING CONFIRMATION ACTION                             */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isConfirmed
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                : 'bg-amber-50 text-amber-700 border-amber-200/70'
            }`}
          >
            {isConfirmed ? <CheckCircle2 size={18} /> : <Clock size={18} />}
          </div>
          <div>
            <div
              className={`font-jakarta font-bold text-sm ${
                isConfirmed ? 'text-emerald-700' : 'text-[#0B1F3A]'
              }`}
            >
              {isConfirmed ? 'Daily Closing Confirmed' : 'Pending Daily Closing Confirmation'}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isConfirmed
                ? `Confirmed by ${existingClosingRecord?.confirmedBy.userName} on ${existingClosingRecord?.confirmedAt}`
                : `Review collection totals for ${activeBranch.name} and seal the daily register.`}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isAdminVerificationOnly ? (
            <div className="px-4 h-10 rounded-xl bg-slate-100 border border-slate-300 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-2">
              <ShieldCheck size={15} className="text-[#D4AF37]" />
              <span>Admin Verification View (Read-Only — BM Closes EOD)</span>
            </div>
          ) : !isConfirmed ? (
            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="w-full sm:w-auto h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-semibold text-xs shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-all"
            >
              <ShieldCheck size={15} />
              <span>Confirm Daily Closing</span>
            </button>
          ) : (
            <div className="px-4 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-manrope font-bold uppercase tracking-wider inline-flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-600" />
              <span>Daily Closing Confirmed</span>
            </div>
          )}
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 6. CONFIRMATION MODAL DIALOG                               */}
      {/* ────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-md overflow-hidden font-body"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck size={16} className="text-[#D4AF37]" />
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    Confirm Daily Closing
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close dialog"
                >
                  <X size={17} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-4 text-xs font-body">
                <div className="p-4 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 space-y-2.5">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-200/70">
                    <span className="text-slate-500 font-semibold">Branch</span>
                    <span className="font-jakarta font-bold text-[#0B1F3A] text-right">
                      {activeBranch.name} ({activeBranch.code || activeBranch.id})
                    </span>
                  </div>

                  <div className="flex justify-between items-center pb-2 border-b border-slate-200/70">
                    <span className="text-slate-500 font-semibold">Closing Date</span>
                    <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                      {displayFormattedDate}
                    </span>
                  </div>

                  <div className="flex justify-between items-center pb-2 border-b border-slate-200/70">
                    <span className="text-slate-500 font-semibold">Total Collections</span>
                    <span className="font-manrope font-bold text-emerald-700 text-sm tabular-nums">
                      ₹{totalCollections.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex justify-between items-center pb-2 border-b border-slate-200/70">
                    <span className="text-slate-500 font-semibold">Pending Collection</span>
                    <span className="font-manrope font-bold text-[#9A7209] text-sm tabular-nums">
                      ₹{totalPending.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-semibold">Total Disbursements</span>
                    <span className="font-manrope font-bold text-slate-500">N/A</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 flex items-start gap-2.5">
                  <Info size={16} className="text-[#0B1F3A] shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Confirming daily closing will mark this branch/date as closed. This action is auditable and seals the daily register.
                  </p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="bg-slate-50/90 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200/90 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmClosing}
                  className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-semibold text-xs shadow-sm inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <ShieldCheck size={15} />
                  <span>Confirm Closing</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default DailyClosingPage;
