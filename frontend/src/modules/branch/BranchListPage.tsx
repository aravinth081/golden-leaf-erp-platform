// ──────────────────────────────────────────────────
// Golden Leaf Finance — Branch Management Module (Admin)
// Strict PDF Specification + Real Functionality + Branch Context Switching
// • Add Branch
// • Edit Branch
// • Disable / Enable Branch (Disable ≠ Delete)
// • Branch Dashboard & Branch Context Filtering
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2, Plus, Edit2, Ban, CheckCircle2,
  LayoutDashboard, X, AlertTriangle, ChevronDown,
  Search, MapPin, Phone, User, RotateCcw,
  Home, ChevronRight
} from 'lucide-react';
import {
  getStoredBranches, createNewBranch, updateExistingBranch,
  toggleBranchStatus, type DetailedBranch
} from '../../services/branchService';
import {
  getPincodeDetailsSync,
  fetchPincodeDetails,
  resolvePincodeByLocationSync,
  fetchPincodeByLocation,
} from '../../services/pincodeService';
import { useUIStore } from '../../store';
import { canActorViewAdminProfiles, isAdminEmployeeRecord } from '../../utils/adminVisibility';

const getAvailableManagers = (): string[] => {
  const showAdmin = canActorViewAdminProfiles();
  try {
    const staffMaster = localStorage.getItem('glf_staff_profiles_master');
    if (staffMaster) {
      const list = JSON.parse(staffMaster);
      if (Array.isArray(list) && list.length > 0) {
        return list
          .filter((p: any) => !p.deletedAt && p.status === 'active' && (showAdmin || !isAdminEmployeeRecord(p)))
          .map((p: any) => `${p.fullName} (${p.role === 'branch_manager' ? 'Branch Manager' : p.role})`);
      }
    }
    const cached = localStorage.getItem('glf_pdf_strict_employees_master') || localStorage.getItem('glf_employees_cache');
    if (cached) {
      const list = JSON.parse(cached);
      if (Array.isArray(list) && list.length > 0) {
        return list
          .filter((emp: any) => showAdmin || !isAdminEmployeeRecord(emp))
          .map((emp: any) => `${emp.name || emp.fullName} (${emp.role || emp.designation || 'Staff'})`);
      }
    }
  } catch (e) {
    // ignore
  }
  return [];
};

export const BranchListPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [branches, setBranches] = useState<DetailedBranch[]>([]);
  const addToast = useUIStore((s) => s.addToast);

  // Global & Local Branch Context
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);

  // Filter & Search States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Disabled'>('all');

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<DetailedBranch | null>(null);
  const [branchToToggle, setBranchToToggle] = useState<DetailedBranch | null>(null);
  const [isLoadingPincode, setIsLoadingPincode] = useState(false);
  const [cityOptions, setCityOptions] = useState<string[]>([]);
  const branchLocEditRef = React.useRef<'init' | 'city' | 'pincode'>('init');
  const branchLocReqIdRef = React.useRef(0);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    address: '',
    city: '',
    state: 'Tamil Nadu',
    pincode: '',
    phone: '',
    email: '',
    manager: '',
    openingDate: new Date().toISOString().split('T')[0],
    maxCapacity: 20,
    status: 'Active' as 'Active' | 'Disabled',
  });

  const loadBranches = () => {
    const list = getStoredBranches();
    setBranches(list);
  };

  useEffect(() => {
    loadBranches();
  }, []);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddModal(false);
        setBranchToToggle(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Open Add Branch Modal
  const handleOpenAddModal = () => {
    branchLocEditRef.current = 'init';
    setEditingBranch(null);
    setCityOptions([]);
    setIsLoadingPincode(false);
    const currentList = getStoredBranches();
    const nextCode = `GL-BR-00${currentList.length + 1}`;
    setFormData({
      name: '',
      code: nextCode,
      address: '',
      city: '',
      state: 'Tamil Nadu',
      pincode: '',
      phone: '',
      email: `${nextCode.toLowerCase()}@goldenleaf.finance`,
      manager: '',
      openingDate: new Date().toISOString().split('T')[0],
      maxCapacity: 20,
      status: 'Active',
    });
    setShowAddModal(true);
  };

  // Auto-open Add Branch modal if user navigated to /branches/add
  useEffect(() => {
    if (location.pathname === '/branches/add') {
      handleOpenAddModal();
    }
  }, [location.pathname]);

  // Open Edit Branch Modal
  const handleOpenEditModal = (branch: DetailedBranch) => {
    branchLocEditRef.current = 'init';
    setEditingBranch(branch);
    setCityOptions(branch.city ? [branch.city] : []);
    setIsLoadingPincode(false);
    setFormData({
      name: branch.name,
      code: branch.code,
      address: branch.address,
      city: branch.city,
      state: branch.state,
      pincode: branch.pincode,
      phone: branch.phone,
      email: branch.email,
      manager: branch.manager,
      openingDate: branch.openingDate,
      maxCapacity: branch.maxCapacity,
      status: branch.status,
    });
    setShowAddModal(true);
  };

  const branchStateRef = React.useRef(formData.state);
  branchStateRef.current = formData.state;

  // Automatic City -> Pincode & State resolution
  useEffect(() => {
    if (!showAddModal || branchLocEditRef.current !== 'city') return;

    const cleanCity = formData.city.trim();
    if (!cleanCity) return;

    const syncMatch = resolvePincodeByLocationSync({
      city: cleanCity,
      state: branchStateRef.current,
      preferDistrictFallback: false,
    });

    if (syncMatch) {
      branchLocEditRef.current = 'init';
      setFormData((prev) => ({
        ...prev,
        pincode: syncMatch.pincode,
        state: syncMatch.state || prev.state,
      }));
      return;
    }

    if (cleanCity.length < 3) return;

    const controller = new AbortController();
    const reqId = ++branchLocReqIdRef.current;
    const timer = setTimeout(async () => {
      setIsLoadingPincode(true);
      try {
        const res = await fetchPincodeByLocation({
          city: cleanCity,
          state: branchStateRef.current,
          signal: controller.signal,
        });
        if (reqId !== branchLocReqIdRef.current || controller.signal.aborted) return;
        if (res) {
          branchLocEditRef.current = 'init';
          setFormData((prev) => ({
            ...prev,
            pincode: res.pincode,
            state: res.state || prev.state,
          }));
        }
      } finally {
        if (reqId === branchLocReqIdRef.current) {
          setIsLoadingPincode(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [formData.city, showAddModal]);

  // Automatic Pincode -> City & State resolution
  const handlePincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    branchLocEditRef.current = 'pincode';
    const rawVal = e.target.value;
    const cleanPin = rawVal.replace(/\D/g, '').slice(0, 6);

    // Update pincode field immediately
    setFormData((prev) => ({ ...prev, pincode: cleanPin }));

    if (cleanPin.length === 6) {
      // 1. Instant local lookup (0ms response)
      const local = getPincodeDetailsSync(cleanPin);
      if (local) {
        setFormData((prev) => ({
          ...prev,
          city: local.city,
          state: local.state || prev.state,
        }));
        if (local.options && local.options.length > 0) {
          setCityOptions(local.options);
        }
      }

      // 2. Authoritative live India Post API (asynchronous)
      setIsLoadingPincode(true);
      try {
        const details = await fetchPincodeDetails(cleanPin);
        if (details && details.city) {
          setFormData((prev) => ({
            ...prev,
            city: details.city,
            state: details.state || prev.state,
          }));
          if (details.options && details.options.length > 0) {
            setCityOptions(details.options);
          }
        }
      } catch (err) {
        // Silently preserve local lookup if network is unavailable
      } finally {
        setIsLoadingPincode(false);
      }
    }
  };

  // Save Branch (Create or Update with Duplicate Prevention)
  const handleSaveBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formData.name.trim();
    const trimmedCode = formData.code.trim();

    if (!trimmedName || !formData.address.trim() || !formData.phone.trim()) {
      addToast({ type: 'error', title: 'Validation Error', message: 'Please fill in all mandatory fields.' });
      return;
    }

    // Duplicate Branch Prevention (by name or code, case-insensitive)
    const currentBranches = getStoredBranches();
    const isDuplicate = currentBranches.some(
      (b) =>
        b.id !== editingBranch?.id &&
        (b.name.trim().toLowerCase() === trimmedName.toLowerCase() ||
         b.code.trim().toLowerCase() === trimmedCode.toLowerCase())
    );

    if (isDuplicate) {
      addToast({
        type: 'error',
        title: 'Duplicate Branch',
        message: `A branch with name "${trimmedName}" or code "${trimmedCode}" already exists.`,
      });
      return;
    }

    if (editingBranch) {
      updateExistingBranch(editingBranch.id, {
        ...formData,
        name: trimmedName,
        code: trimmedCode,
      });
      addToast({
        type: 'success',
        title: 'Branch Updated',
        message: `${trimmedName} details have been updated.`,
      });
    } else {
      const created = createNewBranch({
        ...formData,
        name: trimmedName,
        code: trimmedCode,
      });
      addToast({
        type: 'success',
        title: 'Branch Created',
        message: `${trimmedName} (${trimmedCode}) is now live.`,
      });
      // Optionally switch context to newly created branch
      setSelectedBranchId(created.id);
    }

    setShowAddModal(false);
    loadBranches();
  };

  // Confirm Disable / Enable Toggle
  const handleConfirmToggle = () => {
    if (!branchToToggle) return;
    const result = toggleBranchStatus(branchToToggle.id);
    if (result) {
      addToast({
        type: result.newStatus === 'Disabled' ? 'warning' : 'success',
        title: `Branch ${result.newStatus}`,
        message: `Branch ${branchToToggle.name} status changed to ${result.newStatus}.`,
      });
      loadBranches();
    }
    setBranchToToggle(null);
  };

  // Switch Branch Context
  const handleSelectBranchContext = (branchId: string | null) => {
    setSelectedBranchId(branchId);
  };

  // Metrics
  const totalBranchesCount = branches.length;
  const activeBranchesCount = branches.filter((b) => b.status === 'Active').length;
  const disabledBranchesCount = branches.filter((b) => b.status === 'Disabled').length;
  const activeSharePct = totalBranchesCount > 0 ? Math.round((activeBranchesCount / totalBranchesCount) * 100) : 0;

  // Active Branch Context
  const activeBranch = branches.find((b) => b.id === selectedBranchId);
  const isValidBranchSelected = Boolean(selectedBranchId && activeBranch);

  // Filtered branches based on active branch context, status filter, and search
  const displayedBranches = branches.filter((b) => {
    // Branch context filter
    if (isValidBranchSelected && b.id !== selectedBranchId) return false;
    // Status filter
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = b.name.toLowerCase().includes(q);
      const matchCode = b.code.toLowerCase().includes(q);
      const matchCity = (b.city || '').toLowerCase().includes(q);
      const matchManager = (b.manager || '').toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchCity && !matchManager) return false;
    }
    return true;
  });

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setSelectedBranchId(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-3 sm:p-5 lg:p-6 flex flex-col gap-5 pb-12 font-sans max-w-full"
    >
      {/* ── 1. EXECUTIVE BREADCRUMB & HEADER ── */}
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
            Branch Management
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
              <Building2 size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Branch Management
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
                Manage operational branches, leadership assignments, and regional branch contexts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs inline-flex items-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap w-fit"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Add Branch</span>
          </button>
        </div>
      </div>

      {/* ── 2. SUMMARY KPI STAT CARDS ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Total Branches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Total Branches
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <Building2 size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
            <span className="font-manrope font-extrabold text-[28px] leading-none text-[#0B1F3A] tabular-nums">
              {totalBranchesCount}
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
              Network
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Registered operational centers
          </p>
        </div>

        {/* Active Branches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Active Branches
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 shrink-0">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
            <span className="font-manrope font-extrabold text-[28px] leading-none text-[#0B1F3A] tabular-nums">
              {activeBranchesCount}
            </span>
            <span className="text-[11px] font-manrope font-semibold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              {activeSharePct}% Operational
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Live and transacting branches
          </p>
        </div>

        {/* Disabled Branches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Disabled Branches
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200/80 flex items-center justify-center text-rose-600 shrink-0">
              <Ban size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
            <span
              className={`font-manrope font-extrabold text-[28px] leading-none tabular-nums ${
                disabledBranchesCount > 0 ? 'text-rose-700' : 'text-[#0B1F3A]'
              }`}
            >
              {disabledBranchesCount}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                disabledBranchesCount === 0
                  ? 'bg-slate-50 text-slate-600 border-slate-200/80'
                  : 'bg-rose-50 text-rose-700 border-rose-200/80'
              }`}
            >
              {disabledBranchesCount === 0 ? 'All Active' : 'On Hold'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Inactive or suspended locations
          </p>
        </div>
      </div>

      {/* ── 3. UNIFIED ALL BRANCHES MASTER PANEL ── */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden"
      >
        {/* Unified Card Header with Context Selector */}
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-display font-bold text-white tracking-wide uppercase flex items-center gap-2.5">
              <span>All Branches Directory</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-manrope font-semibold text-slate-200 tabular-nums">
                {displayedBranches.length} {displayedBranches.length === 1 ? 'Branch' : 'Branches'}
              </span>
            </h2>
          </div>

          {/* Integrated Branch Context Selector */}
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider hidden md:inline">
              Branch Context:
            </span>
            <div className="relative min-w-[210px] sm:min-w-[250px]">
              <select
                value={selectedBranchId || ''}
                onChange={(e) => handleSelectBranchContext(e.target.value ? e.target.value : null)}
                className="h-9 w-full appearance-none pl-3.5 pr-9 rounded-xl bg-[#0B1F3A]/55 hover:bg-white/10 text-white border border-[#D4AF37]/45 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 text-xs font-semibold cursor-pointer transition-colors"
              >
                <option value="" className="text-[#0B1F3A] bg-white">All Branches (Global)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id} className="text-[#0B1F3A] bg-white">
                    {b.name} {b.status === 'Disabled' ? '(Disabled)' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#D4AF37] pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Context Filtering Notice Banner (Visible only when filtering by a specific branch) */}
        {isValidBranchSelected && activeBranch && (
          <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/80 px-5 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#7A5A0B] font-medium flex-wrap">
              <span className="w-2 h-2 rounded-full bg-[#C9A227] shrink-0" />
              <span>
                Filtered to Branch Context:{' '}
                <strong className="text-[#0B1F3A] font-bold">{activeBranch.name}</strong>
              </span>
              {activeBranch.code && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6D5A7] text-[#7A5A0B] font-manrope font-semibold tabular-nums text-[11px]">
                  {activeBranch.code}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleSelectBranchContext(null)}
              className="h-7 px-3 rounded-lg bg-white border border-[#E6D5A7] hover:bg-[#F4ECD6] text-[#0B1F3A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors w-fit"
            >
              <X size={13} />
              <span>Show All Branches</span>
            </button>
          </div>
        )}

        {/* Integrated Toolbar: Search & Status Filters */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search branch by name, code, manager, city..."
              className="h-10 w-full pl-9 pr-8 rounded-xl border border-slate-200/90 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status Filter Tabs */}
          <div className="inline-flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/80 w-fit">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                statusFilter === 'all'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white/60'
              }`}
            >
              <span>All</span>
              <span className="font-manrope tabular-nums">({totalBranchesCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Active')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                statusFilter === 'Active'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-emerald-700 hover:bg-white/60'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusFilter === 'Active' ? 'bg-white' : 'bg-emerald-500'}`} />
              <span>Active</span>
              <span className="font-manrope tabular-nums">({activeBranchesCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Disabled')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                statusFilter === 'Disabled'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-rose-700 hover:bg-white/60'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusFilter === 'Disabled' ? 'bg-white' : 'bg-rose-500'}`} />
              <span>Disabled</span>
              <span className="font-manrope tabular-nums">({disabledBranchesCount})</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto w-full custom-scrollbar">
          {displayedBranches.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mb-3">
                <Building2 size={22} />
              </div>
              <h3 className="text-sm font-display font-bold text-[#0B1F3A]">
                No matching branches found
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
                {searchQuery || statusFilter !== 'all' || isValidBranchSelected
                  ? 'No branches match your active filters or search term.'
                  : 'No branch records found in the system.'}
              </p>
              {(searchQuery || statusFilter !== 'all' || isValidBranchSelected) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs transition-colors border border-slate-200/90 shadow-2xs inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse font-sans min-w-[700px]">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[#7A5A0B] font-semibold text-[11px] uppercase tracking-[0.06em]">
                  <th className="py-3.5 px-6 text-left whitespace-nowrap">Branch Details</th>
                  <th className="py-3.5 px-6 text-left whitespace-nowrap">Manager &amp; Contact</th>
                  <th className="py-3.5 px-6 text-center whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedBranches.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF8F3]/60 transition-colors">
                    {/* BRANCH DETAILS */}
                    <td className="py-4 px-6 text-left">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]/80 flex items-center justify-center text-[#9A7209] shrink-0 mt-0.5">
                          <Building2 size={16} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-bold text-[#0B1F3A] text-sm">{b.name}</span>
                            {b.code && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/90 text-[11px] text-[#0B1F3A] font-manrope font-semibold tabular-nums whitespace-nowrap">
                                {b.code}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-1">
                            <MapPin size={12} className="text-[#9A7209] shrink-0" />
                            <span>
                              {b.city || 'Tamil Nadu'}, {b.state || 'India'}
                              {b.pincode ? (
                                <>
                                  {' '}&bull;{' '}
                                  <span className="font-manrope tabular-nums">{b.pincode}</span>
                                </>
                              ) : null}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* MANAGER & CONTACT */}
                    <td className="py-4 px-6 text-left">
                      <div
                        className={`text-[13px] flex items-center gap-1.5 ${
                          b.manager ? 'font-semibold text-[#0B1F3A]' : 'font-medium text-slate-400'
                        }`}
                      >
                        <User size={13} className="text-slate-400 shrink-0" />
                        <span>{b.manager || 'Not Assigned'}</span>
                      </div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-1 font-manrope tabular-nums">
                        <Phone size={12} className="text-slate-400 shrink-0" />
                        <span>{b.phone || '—'}</span>
                      </div>
                    </td>

                    {/* STATUS */}
                    <td className="py-4 px-6 text-center">
                      <span
                        className={`whitespace-nowrap inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          b.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                            : 'bg-rose-50 text-rose-700 border-rose-200/80'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            b.status === 'Active' ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                        {b.status}
                      </span>
                    </td>

                    {/* ACTIONS */}
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                        {/* Branch Dashboard */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBranchId(b.id);
                            navigate(`/branches/${b.id}/dashboard`);
                          }}
                          className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white text-xs font-semibold transition-colors shadow-2xs border border-[#D4AF37]/40 inline-flex items-center gap-1.5 cursor-pointer"
                          title="Open Branch Dashboard"
                        >
                          <LayoutDashboard size={13} className="text-[#D4AF37]" />
                          <span>Dashboard</span>
                        </button>

                        {/* Edit Branch */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(b)}
                          className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold transition-colors border border-slate-200/90 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
                          title="Edit Branch"
                        >
                          <Edit2 size={13} className="text-slate-500" />
                          <span>Edit</span>
                        </button>

                        {/* Disable / Enable Branch */}
                        <button
                          type="button"
                          onClick={() => setBranchToToggle(b)}
                          className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors border shadow-2xs inline-flex items-center gap-1.5 cursor-pointer ${
                            b.status === 'Active'
                              ? 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                          title={b.status === 'Active' ? 'Disable Branch' : 'Enable Branch'}
                        >
                          {b.status === 'Active' ? (
                            <>
                              <Ban size={13} />
                              <span>Disable</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={13} />
                              <span>Enable</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Table Footer */}
        {displayedBranches.length > 0 && (
          <div className="px-6 py-3 bg-[#FAF8F3]/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Showing{' '}
              <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                {displayedBranches.length}
              </span>{' '}
              of{' '}
              <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                {branches.length}
              </span>{' '}
              registered branches
            </span>
            <span>
              Active:{' '}
              <span className="font-manrope font-semibold text-emerald-700 tabular-nums">
                {activeBranchesCount}
              </span>{' '}
              &bull; Disabled:{' '}
              <span className="font-manrope font-semibold text-rose-700 tabular-nums">
                {disabledBranchesCount}
              </span>
            </span>
          </div>
        )}
      </motion.div>

      {/* ── 4. ADD / EDIT BRANCH MODAL ── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showAddModal && (
            <div
              onClick={() => setShowAddModal(false)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl border border-slate-200/90 w-[min(94vw,620px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
              >
                {/* Modal Header */}
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                      {editingBranch ? `Edit Branch: ${editingBranch.name}` : 'Add Branch'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Modal Form Body */}
                <form onSubmit={handleSaveBranch} className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs">
                  {/* Branch Name & Code */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Branch Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="e.g. Madurai Central Branch"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Branch Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.code}
                        onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                        placeholder="e.g. GL-BR-006"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 bg-slate-50 font-manrope font-semibold tabular-nums text-[13px] text-[#0B1F3A] transition-all"
                      />
                    </div>
                  </div>

                  {/* Address */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                      Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="Plot / Door No., Street, Landmark"
                      className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white transition-all"
                    />
                  </div>

                  {/* City, State, Pincode */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        City *
                      </label>
                      <input
                        type="text"
                        required
                        list="branch-city-list"
                        value={formData.city}
                        onChange={(e) => {
                          branchLocEditRef.current = 'city';
                          setFormData({ ...formData, city: e.target.value });
                        }}
                        placeholder="e.g. Chennai"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                      {cityOptions.length > 0 && (
                        <datalist id="branch-city-list">
                          {cityOptions.map((opt) => (
                            <option key={opt} value={opt} />
                          ))}
                        </datalist>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        State *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.state}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                        placeholder="e.g. Tamil Nadu"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>

                    <div>
                      <label className="flex items-center justify-between text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        <span>Pincode *</span>
                        {isLoadingPincode && (
                          <span className="text-[10px] text-[#9A7209] font-medium normal-case tracking-normal">
                            resolving...
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={formData.pincode}
                        onChange={handlePincodeChange}
                        placeholder="600001"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 font-manrope tabular-nums text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>
                  </div>

                  {/* Phone & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Contact Phone *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="+91 44 2345 6789"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 font-manrope tabular-nums text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="branch@goldenleaf.finance"
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>
                  </div>

                  {/* Manager & Opening Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Branch Manager
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          list="branch-manager-options"
                          value={formData.manager}
                          onChange={(e) => setFormData({ ...formData, manager: e.target.value })}
                          placeholder="Type or select manager..."
                          className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white font-medium transition-all"
                        />
                        <datalist id="branch-manager-options">
                          {getAvailableManagers().map((mgr) => (
                            <option key={mgr} value={mgr} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Opening Date
                      </label>
                      <input
                        type="date"
                        value={formData.openingDate}
                        onChange={(e) => setFormData({ ...formData, openingDate: e.target.value })}
                        className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 font-manrope tabular-nums text-[13px] text-[#0B1F3A] bg-white transition-all"
                      />
                    </div>
                  </div>

                  {/* Modal Footer Buttons */}
                  <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs border border-slate-200/90 cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm transition-all cursor-pointer"
                    >
                      {editingBranch ? 'Save Changes' : 'Add Branch'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ── 5. DISABLE / ENABLE CONFIRMATION DIALOG ── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {branchToToggle && (
            <div
              onClick={() => setBranchToToggle(null)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm font-sans cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl border border-slate-200/90 w-[min(94vw,460px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative cursor-default"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">
                      {branchToToggle.status === 'Active' ? 'Disable Branch' : 'Enable Branch'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBranchToToggle(null)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-5 sm:p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1 font-sans">
                  <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#0B1F3A]">
                    <AlertTriangle size={18} className="shrink-0 text-[#9A7209] mt-0.5" />
                    <div>
                      <p className="font-display font-bold text-sm text-[#0B1F3A]">
                        {branchToToggle.status === 'Active'
                          ? 'Disable this branch?'
                          : 'Re-enable this branch?'}
                      </p>
                      <p className="mt-1 text-slate-600 leading-relaxed text-xs">
                        {branchToToggle.status === 'Active'
                          ? `Disabling "${branchToToggle.name}" marks the branch as inactive. Existing loans, collections, and borrower records remain preserved.`
                          : `Re-enabling "${branchToToggle.name}" restores the branch to Active status for operations.`}
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-50/80 rounded-xl space-y-2 border border-slate-200/90 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 font-medium">Branch Name</span>
                      <span className="font-bold text-[#0B1F3A] text-right">{branchToToggle.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 font-medium">Branch Code</span>
                      <span className="font-manrope font-semibold text-[#0B1F3A] tabular-nums">{branchToToggle.code}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 font-medium">Current Status</span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          branchToToggle.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                            : 'bg-rose-50 text-rose-700 border-rose-200/80'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            branchToToggle.status === 'Active' ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                        {branchToToggle.status}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setBranchToToggle(null)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold border border-slate-200/90 cursor-pointer flex-1 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmToggle}
                      className={`h-10 px-4 rounded-xl text-white font-bold shadow-sm cursor-pointer flex-1 transition-colors ${
                        branchToToggle.status === 'Active'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {branchToToggle.status === 'Active' ? 'Confirm Disable' : 'Confirm Enable'}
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

export default BranchListPage;
