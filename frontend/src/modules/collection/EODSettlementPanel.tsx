// ──────────────────────────────────────────────────
// Golden Leaf Finance — End of the Day (EOD) Settlement Panel
// Integrated Multi-Tier Architecture:
// 1. CRO (Customer Relationship Officer): Enters collected currency note counts (500, 2000, 100, 50, etc.)
// 2. Branch Manager: Inspects physical notes, verifies reconciliation, and accepts into safe vault
// 3. Admin: Reviews consolidated settlements across branches and exports official PDF audit reports
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Banknote,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Calendar,
  Download,
  Eye,
  FileText,
  Search,
  Plus,
  Minus,
  Send,
  Lock,
  Archive,
  X,
  QrCode,
  Layers,
  Calculator,
  Home,
  ChevronRight,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import {
  getStoredEODSettlements,
  submitEODSettlement,
  verifyEODSettlement,
  rejectEODSettlement,
  calculatePhysicalCashTotal,
  type EODSettlementRecord,
  type DenominationBreakdown,
} from '../../services/eodService';
import {
  generateEODSettlementPDF,
  generateEODSettlementPDFBlobUrl,
  generateConsolidatedEODPDF,
} from '../../utils/pdfLazy';
import { getMonitoredCollections } from '../../services/monitoringDataService';

const getTodayLocalISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const EMPTY_DENOMINATIONS: DenominationBreakdown = {
  notes2000: 0,
  notes500: 0,
  notes200: 0,
  notes100: 0,
  notes50: 0,
  notes20: 0,
  notes10: 0,
  coins: 0,
};

export const EODSettlementPanel: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);

  const userRole = (user?.customClaims?.role || 'collection_agent') as string;
  const isCRO = userRole === 'collection_agent';
  const isBranchManager = userRole === 'branch_manager';
  const isAdmin = userRole === 'admin' || userRole === 'area_manager';

  // Identity
  const employeeId = user?.uid || 'EMP-001';
  const employeeName = user?.displayName || user?.email?.split('@')[0] || (isCRO ? 'CRO Officer' : isBranchManager ? 'Branch Manager' : 'Administrator');
  const branchId = user?.customClaims?.branchId || 'BR-01';
  const branchName = user?.customClaims?.branchName || 'Main Branch';

  // State
  const [settlements, setSettlements] = useState<EODSettlementRecord[]>([]);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>(() => getTodayLocalISO());
  const [dateScope, setDateScope] = useState<'all' | 'selected'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'VERIFIED' | 'PENDING_BRANCH_MANAGER' | 'REJECTED'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [branches, setBranches] = useState<DetailedBranch[]>([]);

  // Navigation Tab
  const [activeTab, setActiveTab] = useState<'cro_entry' | 'bm_verifications' | 'admin_audit'>(
    isCRO ? 'cro_entry' : isBranchManager ? 'bm_verifications' : 'admin_audit'
  );

  // CRO Denomination Form State (Prominently includes 500, 200, 100, 50 as requested)
  const [denominations, setDenominations] = useState<DenominationBreakdown>({ ...EMPTY_DENOMINATIONS });

  const [centersCovered, setCentersCovered] = useState('');
  const [upiCount, setUpiCount] = useState<number>(0);
  const [upiAmount, setUpiAmount] = useState<number>(0);
  const [croRemarks, setCroRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Verification Modal for Branch Manager
  const [inspectModal, setInspectModal] = useState<{
    isOpen: boolean;
    record: EODSettlementRecord | null;
    bmRemarks: string;
    safeLocker: string;
    actionType: 'VERIFY' | 'REJECT';
  }>({
    isOpen: false,
    record: null,
    bmRemarks: 'Physical currency notes inspected, counted, and deposited into safe locker.',
    safeLocker: 'Main Safe Vault Locker #01',
    actionType: 'VERIFY',
  });

  // PDF Preview Modal
  const [pdfPreview, setPdfPreview] = useState<{
    isOpen: boolean;
    url: string | null;
    title: string;
  }>({
    isOpen: false,
    url: null,
    title: '',
  });

  // Load settlements & branches
  const loadData = () => {
    setSettlements(getStoredEODSettlements());
    setBranches(getStoredBranches());
  };

  useEffect(() => {
    loadData();
    window.addEventListener('glf_eod_updated', loadData);
    window.addEventListener('storage', loadData);
    return () => {
      window.removeEventListener('glf_eod_updated', loadData);
      window.removeEventListener('storage', loadData);
    };
  }, []);

  // System Cash Collections for CRO Today
  const systemMetrics = useMemo(() => {
    const allCollections = getMonitoredCollections(branchId);
    // Filter for today & this agent (or fallback to active collections)
    let totalCash = 0;
    let totalUPI = 0;
    let count = 0;

    allCollections.forEach((c) => {
      if (c.status === 'collected') {
        count++;
        if (c.paymentMode?.toLowerCase().includes('upi') || c.paymentMode?.toLowerCase().includes('bank')) {
          totalUPI += c.collectedAmount;
        } else {
          totalCash += c.collectedAmount;
        }
      }
    });

    return { totalCash, totalUPI, totalCollected: totalCash + totalUPI, count };
  }, [branchId]);

  // Real-time Physical Cash Total calculation
  const physicalCashTotal = useMemo(() => {
    return calculatePhysicalCashTotal(denominations);
  }, [denominations]);

  // Variance calculation (Physical Cash - System Expected Cash)
  const cashVariance = useMemo(() => {
    return physicalCashTotal - systemMetrics.totalCash;
  }, [physicalCashTotal, systemMetrics.totalCash]);

  // Quick helper to increment/decrement notes
  const updateNoteCount = (key: keyof DenominationBreakdown, delta: number) => {
    setDenominations((prev) => ({
      ...prev,
      [key]: Math.max(0, (Number(prev[key]) || 0) + delta),
    }));
  };

  const setNoteDirect = (key: keyof DenominationBreakdown, val: string) => {
    const parsed = parseInt(val, 10);
    setDenominations((prev) => ({
      ...prev,
      [key]: isNaN(parsed) ? 0 : Math.max(0, parsed),
    }));
  };

  // Preset button to quickly populate exact count for demonstration
  const handleQuickMatch = () => {
    // 43,000 = 80 x 500 (40,000) + 10 x 200 (2,000) + 8 x 100 (800) + 4 x 50 (200)
    setDenominations({
      notes2000: 0,
      notes500: 80,
      notes200: 10,
      notes100: 8,
      notes50: 4,
      notes20: 0,
      notes10: 0,
      coins: 0,
    });
    addToast({
      type: 'info',
      title: 'Denominations Filled',
      message: '₹43,000 note counts populated (₹500 x 80, ₹200 x 10, ₹100 x 8, ₹50 x 4).',
    });
  };

  // Submit EOD Settlement by CRO
  const handleCROSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (physicalCashTotal === 0 && upiAmount === 0) {
      addToast({
        type: 'warning',
        title: 'Empty Cash Settlement',
        message: 'Please enter physical note counts for the day before submitting.',
      });
      return;
    }

    if (cashVariance !== 0 && croRemarks.trim().length < 10) {
      addToast({
        type: 'warning',
        title: 'Variance Explanation Required',
        message: 'A cash variance was detected. Please provide detailed comments explaining the shortage or excess.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      submitEODSettlement({
        agentId: employeeId,
        agentName: employeeName,
        agentRole: 'Customer Relationship Officer (CRO)',
        branchId,
        branchName,
        centersCovered: centersCovered.trim() || 'Center Field Route',
        date: dateFilter,
        systemExpectedCash: systemMetrics.totalCash,
        systemDigitalAmount: upiAmount,
        totalReceiptsCount: systemMetrics.count,
        denominations,
        upiTransactionCount: upiCount,
        upiTotalAmount: upiAmount,
        croRemarks: croRemarks.trim() || 'All physical cash counted and handover ready for safe deposit.',
      });

      addToast({
        type: 'success',
        title: 'EOD Settlement Submitted',
        message: 'Cash note counts submitted. Awaiting Branch Manager physical verification & safe deposit.',
      });

      // Reset form denominations & fields to 0
      setDenominations({ ...EMPTY_DENOMINATIONS });
      setCroRemarks('');
      setCentersCovered('');
      setUpiCount(0);
      setUpiAmount(0);
    } catch (err) {
      console.error('Failed to submit EOD:', err);
      addToast({
        type: 'error',
        title: 'Submission Error',
        message: 'Could not submit EOD settlement. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Branch Manager Action (Verify / Reject)
  const handleConfirmBMAction = () => {
    if (!inspectModal.record) return;

    if (inspectModal.actionType === 'VERIFY') {
      verifyEODSettlement({
        settlementId: inspectModal.record.id,
        bmId: employeeId,
        bmName: employeeName,
        bmRole: 'Branch Manager',
        bmRemarks: inspectModal.bmRemarks.trim(),
        safeBoxReference: inspectModal.safeLocker.trim(),
      });

      addToast({
        type: 'success',
        title: 'Physical Cash Verified & Locked',
        message: `${inspectModal.record.agentName}'s settlement verified and deposited into ${inspectModal.safeLocker}.`,
      });
    } else {
      if (!inspectModal.bmRemarks.trim()) {
        addToast({
          type: 'warning',
          title: 'Reason Required',
          message: 'Please provide remarks stating why physical cash was returned for recount.',
        });
        return;
      }

      rejectEODSettlement(
        inspectModal.record.id,
        employeeName,
        'Branch Manager',
        inspectModal.bmRemarks.trim()
      );

      addToast({
        type: 'info',
        title: 'Recount Requested',
        message: 'Settlement returned to CRO for denomination recounting.',
      });
    }

    setInspectModal({ isOpen: false, record: null, bmRemarks: '', safeLocker: '', actionType: 'VERIFY' });
  };

  const closePdfPreview = () => {
    if (pdfPreview.url && pdfPreview.url.startsWith('blob:')) {
      URL.revokeObjectURL(pdfPreview.url);
    }
    setPdfPreview({ isOpen: false, url: null, title: '' });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pdfPreview.isOpen) {
        if (pdfPreview.url && pdfPreview.url.startsWith('blob:')) {
          URL.revokeObjectURL(pdfPreview.url);
        }
        setPdfPreview({ isOpen: false, url: null, title: '' });
      } else if (inspectModal.isOpen) {
        setInspectModal({ isOpen: false, record: null, bmRemarks: '', safeLocker: '', actionType: 'VERIFY' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfPreview.isOpen, pdfPreview.url, inspectModal.isOpen]);

  // PDF Preview Action
  const handleOpenPDFPreview = async (rec: EODSettlementRecord) => {
    try {
      const url = await generateEODSettlementPDFBlobUrl(rec);
      if (pdfPreview.url && pdfPreview.url.startsWith('blob:')) {
        URL.revokeObjectURL(pdfPreview.url);
      }
      setPdfPreview({
        isOpen: true,
        url,
        title: `EOD Settlement — ${rec.id} (${rec.agentName})`,
      });
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      addToast({
        type: 'error',
        title: 'PDF Generation Error',
        message: 'Could not create PDF preview.',
      });
    }
  };

  // Filtered lists
  const mySettlements = useMemo(() => {
    return settlements.filter((s) => s.agentId === employeeId || s.agentName === employeeName);
  }, [settlements, employeeId, employeeName]);

  const pendingBMQueue = useMemo(() => {
    return settlements.filter((s) => s.status === 'PENDING_BRANCH_MANAGER' && (isBranchManager ? s.branchId === branchId : true));
  }, [settlements, isBranchManager, branchId]);

  const baseRegisterSettlements = useMemo(() => {
    const scoped = isCRO ? mySettlements : settlements;
    return scoped.filter((s) => {
      if (isAdmin && selectedBranchFilter !== 'all' && s.branchId !== selectedBranchFilter) {
        return false;
      }
      if (dateScope === 'selected' && dateFilter && s.date !== dateFilter) {
        return false;
      }
      return true;
    });
  }, [isCRO, mySettlements, settlements, isAdmin, selectedBranchFilter, dateScope, dateFilter]);

  const filteredRegisterSettlements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseRegisterSettlements.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.agentName.toLowerCase().includes(q) ||
        s.agentId.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q) ||
        (s.safeBoxReference && s.safeBoxReference.toLowerCase().includes(q)) ||
        (s.verifiedBy?.userName && s.verifiedBy.userName.toLowerCase().includes(q))
      );
    });
  }, [baseRegisterSettlements, statusFilter, searchQuery]);

  // Admin KPI metrics (responsive to selected branch & date scope)
  const adminKPIs = useMemo(() => {
    const verifiedList = baseRegisterSettlements.filter((s) => s.status === 'VERIFIED');
    const totalPhysicalCash = verifiedList.reduce((acc, s) => acc + s.physicalCashTotal, 0);
    const totalDigital = verifiedList.reduce((acc, s) => acc + s.systemDigitalAmount, 0);
    const notes500Total = verifiedList.reduce((acc, s) => acc + (s.denominations.notes500 || 0), 0);
    const notes2000Total = verifiedList.reduce((acc, s) => acc + (s.denominations.notes2000 || 0), 0);

    const verifiedCount = verifiedList.length;
    const pendingCount = baseRegisterSettlements.filter(
      (s) => s.status === 'PENDING_BRANCH_MANAGER'
    ).length;

    return {
      totalPhysicalCash,
      totalDigital,
      grandTotal: totalPhysicalCash + totalDigital,
      notes500Total,
      notes2000Total,
      verifiedCount,
      pendingCount,
    };
  }, [baseRegisterSettlements]);

  const selectedBranchLabel = useMemo(() => {
    if (selectedBranchFilter === 'all') return 'All Branches';
    return branches.find((b) => b.id === selectedBranchFilter)?.name || selectedBranchFilter;
  }, [selectedBranchFilter, branches]);

  const hasActiveRegisterFilters =
    (isAdmin && selectedBranchFilter !== 'all') ||
    dateScope !== 'all' ||
    statusFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const resetRegisterFilters = () => {
    if (isAdmin) setSelectedBranchFilter('all');
    setDateScope('all');
    setDateFilter(getTodayLocalISO());
    setStatusFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="w-full flex flex-col gap-5 font-sans text-[#0B1F3A]">
      {/* ── 1. EXECUTIVE INSTITUTIONAL HEADER & BREADCRUMB ── */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Home size={13} className="text-slate-400" />
          <ChevronRight size={12} className="text-slate-400" />
          <span>{isAdmin ? 'Admin' : isBranchManager ? 'Branch' : 'Field'}</span>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">EOD Cash Settlement</span>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#0B1F3A] font-manrope">
                End of the Day (EOD) Cash Settlement
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                <span>Denomination Verified</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl leading-relaxed">
              {isCRO
                ? 'Enter your physical currency note counts (₹500, ₹200, ₹100, ₹50) collected from field centers for Branch Manager safe vault verification.'
                : isBranchManager
                ? 'Inspect and verify CRO physical currency denominations before depositing cash into the branch safe vault.'
                : 'Consolidated audit register of verified daily cash settlements, denomination counts across branches, safe vault deposits, and official PDF exports.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  generateConsolidatedEODPDF(
                    filteredRegisterSettlements,
                    selectedBranchLabel,
                    dateScope === 'all' ? 'All Dates' : dateFilter
                  )
                }
                className="h-10 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs inline-flex items-center gap-2 shadow-xs border border-[#0B1F3A] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download size={14} className="text-[#D4AF37]" />
                <span>Export Consolidated PDF</span>
              </button>
            )}

            {isCRO && (
              <button
                type="button"
                onClick={handleQuickMatch}
                className="h-10 px-3.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F3ECE0] text-[#0B1F3A] font-bold text-xs border border-[#E6D5A7] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Fill note counts matching ₹43,000 for demonstration"
              >
                <Calculator size={14} className="text-[#D4AF37]" />
                <span>Quick Auto-Count Preset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Role Segmented Tab Navigation (CRO & Branch Manager) */}
      {(isCRO || isBranchManager) && (
        <div className="bg-white p-1.5 rounded-2xl border border-slate-200/90 shadow-xs w-fit flex items-center gap-1.5 flex-wrap">
          {isCRO && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('cro_entry')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'cro_entry'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                <Banknote size={15} className={activeTab === 'cro_entry' ? 'text-[#D4AF37]' : 'text-slate-500'} />
                <span>Denomination Cash Entry</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('admin_audit')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'admin_audit'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                <Archive size={15} className={activeTab === 'admin_audit' ? 'text-[#D4AF37]' : 'text-slate-500'} />
                <span>My Past EOD Settlements</span>
              </button>
            </>
          )}

          {isBranchManager && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('bm_verifications')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'bm_verifications'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                <ShieldCheck size={15} className={activeTab === 'bm_verifications' ? 'text-[#D4AF37]' : 'text-slate-500'} />
                <span>Pending CRO Cash Verifications</span>
                {pendingBMQueue.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold leading-none font-manrope tabular-nums">
                    {pendingBMQueue.length} Pending
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('admin_audit')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'admin_audit'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 size={15} className={activeTab === 'admin_audit' ? 'text-[#D4AF37]' : 'text-slate-500'} />
                <span>Verified Safe Vault Archive</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* ── 2. CRO DENOMINATION ENTRY FORM ── */}
      {activeTab === 'cro_entry' && (
        <form onSubmit={handleCROSubmit} className="flex flex-col gap-6">
          {/* System Collection Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                System Cash Expected
              </span>
              <span className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums block mt-1.5">
                ₹{systemMetrics.totalCash.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                From field borrower collections
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Digital / UPI Collections
              </span>
              <span className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums block mt-1.5">
                {upiAmount > 0 ? `₹${upiAmount.toLocaleString('en-IN')}` : ''}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block font-medium font-manrope tabular-nums">
                {upiCount > 0 ? `${upiCount} QR Transactions Verified` : 'QR Transactions'}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Day Recovery
              </span>
              <span className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums block mt-1.5">
                {(systemMetrics.totalCash + upiAmount) > 0 ? `₹${(systemMetrics.totalCash + upiAmount).toLocaleString('en-IN')}` : ''}
              </span>
              <span className="text-[11px] text-emerald-700 mt-1 block font-medium font-manrope tabular-nums">
                {systemMetrics.count} Borrower Receipts
              </span>
            </div>

            {/* Reconciliation Live Status Box */}
            <div
              className={`rounded-2xl border p-4 sm:p-5 shadow-xs flex flex-col justify-between ${
                cashVariance === 0
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : cashVariance < 0
                  ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                  : 'bg-amber-50/70 border-amber-200 text-amber-900'
              }`}
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider block">
                  Reconciliation Status
                </span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  {cashVariance === 0 ? (
                    <CheckCircle2 size={17} className="text-emerald-700 shrink-0" />
                  ) : (
                    <AlertTriangle size={17} className="text-rose-700 shrink-0" />
                  )}
                  <strong className="text-sm font-extrabold font-manrope tabular-nums">
                    {cashVariance === 0
                      ? 'Exact Match (100% Balanced)'
                      : cashVariance < 0
                      ? `Shortage of ₹${Math.abs(cashVariance).toLocaleString('en-IN')}`
                      : `Excess of ₹${cashVariance.toLocaleString('en-IN')}`}
                  </strong>
                </div>
              </div>
              <span className="text-[11px] opacity-85 mt-1 block font-manrope tabular-nums">
                Physical Cash: ₹{physicalCashTotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* DENOMINATION NOTE COUNTING GRID (Specifically Highlighting 500, 2000, 100, 50) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-3.5 sm:p-6 lg:p-7 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 sm:pb-5 border-b border-slate-200/80">
              <div>
                <h3 className="text-base sm:text-lg font-black text-[#0B1F3A] font-manrope flex items-center gap-2">
                  <Banknote className="text-[#D4AF37] shrink-0" size={22} />
                  <span>Physical Currency Denominations &amp; Notes Count</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Enter note-by-note count for physical cash bundle handover to the Branch Manager.
                </p>
              </div>

              {/* Running Physical Total Badge */}
              <div className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-[#0B1F3A] text-white flex items-center justify-between sm:justify-start gap-2.5 shadow-sm">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-300">
                  Total Physical Cash:
                </span>
                <span className="text-lg font-black text-[#F5D061] font-mono">
                  ₹{physicalCashTotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* PRIMARY REQUIRED DENOMINATIONS: ₹500, ₹200, ₹100 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4 mt-4 sm:mt-6">
              {/* ₹500 Notes Card */}
              <div className="p-3.5 sm:p-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50/70 transition-all flex flex-col justify-between shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-extrabold text-xs font-mono tracking-wide shrink-0">
                    ₹500 NOTE
                  </span>
                  <span className="text-xs font-bold text-emerald-900 font-mono text-right truncate">
                    = ₹{((denominations.notes500 || 0) * 500).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1.5">
                    Number of ₹500 Notes
                  </label>
                  <div className="flex items-center gap-1.5 sm:gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes500', -1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Decrease ₹500 notes"
                    >
                      <Minus size={14} />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={denominations.notes500 || ''}
                      onChange={(e) => setNoteDirect('notes500', e.target.value)}
                      placeholder=""
                      className="flex-1 min-w-0 h-9 px-2 sm:px-3 rounded-xl bg-white border border-slate-300 text-center font-extrabold text-slate-900 text-sm focus:outline-none focus:border-emerald-600 shadow-2xs"
                    />
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes500', 1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Increase ₹500 notes"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2.5">
                    {[10, 20, 50].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => updateNoteCount('notes500', step)}
                        className="flex-1 py-1 rounded-lg bg-white/90 hover:bg-white text-[11px] font-bold text-emerald-800 border border-emerald-200 shadow-2xs transition-all active:scale-95 cursor-pointer touch-target min-h-[30px]"
                      >
                        +{step}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ₹200 Notes Card */}
              <div className="p-3.5 sm:p-4 rounded-2xl border-2 border-orange-300 bg-orange-50/40 hover:bg-orange-50/70 transition-all flex flex-col justify-between shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-orange-600 text-white font-extrabold text-xs font-mono tracking-wide shrink-0">
                    ₹200 NOTE
                  </span>
                  <span className="text-xs font-bold text-orange-900 font-mono text-right truncate">
                    = ₹{((denominations.notes200 || 0) * 200).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1.5">
                    Number of ₹200 Notes
                  </label>
                  <div className="flex items-center gap-1.5 sm:gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes200', -1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Decrease ₹200 notes"
                    >
                      <Minus size={14} />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={denominations.notes200 || ''}
                      onChange={(e) => setNoteDirect('notes200', e.target.value)}
                      placeholder=""
                      className="flex-1 min-w-0 h-9 px-2 sm:px-3 rounded-xl bg-white border border-slate-300 text-center font-extrabold text-slate-900 text-sm focus:outline-none focus:border-orange-600 shadow-2xs"
                    />
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes200', 1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Increase ₹200 notes"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2.5">
                    {[5, 10, 20].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => updateNoteCount('notes200', step)}
                        className="flex-1 py-1 rounded-lg bg-white/90 hover:bg-white text-[11px] font-bold text-orange-800 border border-orange-200 shadow-2xs transition-all active:scale-95 cursor-pointer touch-target min-h-[30px]"
                      >
                        +{step}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ₹100 Notes Card */}
              <div className="p-3.5 sm:p-4 rounded-2xl border-2 border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50/70 transition-all flex flex-col justify-between shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-700 text-white font-extrabold text-xs font-mono tracking-wide shrink-0">
                    ₹100 NOTE
                  </span>
                  <span className="text-xs font-bold text-indigo-900 font-mono text-right truncate">
                    = ₹{((denominations.notes100 || 0) * 100).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1.5">
                    Number of ₹100 Notes
                  </label>
                  <div className="flex items-center gap-1.5 sm:gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes100', -1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Decrease ₹100 notes"
                    >
                      <Minus size={14} />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={denominations.notes100 || ''}
                      onChange={(e) => setNoteDirect('notes100', e.target.value)}
                      placeholder=""
                      className="flex-1 min-w-0 h-9 px-2 sm:px-3 rounded-xl bg-white border border-slate-300 text-center font-extrabold text-slate-900 text-sm focus:outline-none focus:border-indigo-600 shadow-2xs"
                    />
                    <button
                      type="button"
                      onClick={() => updateNoteCount('notes100', 1)}
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 active:scale-95 transition-all cursor-pointer touch-target min-w-[32px]"
                      title="Increase ₹100 notes"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2.5">
                    {[5, 10, 20].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => updateNoteCount('notes100', step)}
                        className="flex-1 py-1 rounded-lg bg-white/90 hover:bg-white text-[11px] font-bold text-indigo-800 border border-indigo-200 shadow-2xs transition-all active:scale-95 cursor-pointer touch-target min-h-[30px]"
                      >
                        +{step}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* SECONDARY DENOMINATIONS: ₹50, ₹20, ₹10, COINS */}
            <div className="mt-4 pt-4 border-t border-slate-200/80">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-3">
                Other Currency Denominations (₹50, ₹20, ₹10, Coins)
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* ₹50 */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>₹50 Note</span>
                    <span className="font-manrope tabular-nums text-teal-700">₹{((denominations.notes50 || 0) * 50).toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={denominations.notes50 || ''}
                    onChange={(e) => setNoteDirect('notes50', e.target.value)}
                    placeholder="Count"
                    className="w-full min-w-0 h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold font-manrope tabular-nums text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                {/* ₹20 */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>₹20 Note</span>
                    <span className="font-manrope tabular-nums text-amber-700">₹{((denominations.notes20 || 0) * 20).toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={denominations.notes20 || ''}
                    onChange={(e) => setNoteDirect('notes20', e.target.value)}
                    placeholder="Count"
                    className="w-full min-w-0 h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold font-manrope tabular-nums text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                {/* ₹10 */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>₹10 Note</span>
                    <span className="font-manrope tabular-nums text-amber-800">₹{((denominations.notes10 || 0) * 10).toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={denominations.notes10 || ''}
                    onChange={(e) => setNoteDirect('notes10', e.target.value)}
                    placeholder="Count"
                    className="w-full min-w-0 h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold font-manrope tabular-nums text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                {/* Coins Total Amount */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Mixed Coins Total</span>
                    <span className="font-manrope tabular-nums text-slate-600">₹{(denominations.coins || 0).toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={denominations.coins || ''}
                    onChange={(e) => setNoteDirect('coins', e.target.value)}
                    placeholder="₹ Amount"
                    className="w-full min-w-0 h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold font-manrope tabular-nums text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* DIGITAL COLLECTION DETAILS & REMARKS SECTION */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Field Routes / Centers covered */}
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Field Centers &amp; Route Covered Today
                </label>
                <input
                  type="text"
                  value={centersCovered}
                  onChange={(e) => setCentersCovered(e.target.value)}
                  placeholder="e.g. Center 01 (Anna Nagar), Center 03 (Shenoy Nagar)"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  required
                />
              </div>

              {/* Digital UPI Amount confirmation */}
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
                  Digital / QR UPI Verified Receipts Amount (INR)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={upiAmount === 0 ? '' : upiAmount}
                    onChange={(e) => setUpiAmount(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0))}
                    className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 text-xs font-bold font-manrope tabular-nums text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                  />
                  <span className="text-xs font-semibold text-slate-500 font-manrope tabular-nums whitespace-nowrap">
                    ({upiCount} Txns)
                  </span>
                </div>
              </div>
            </div>

            {/* CRO Closing Remarks */}
            <div>
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
                CRO Closing Comments &amp; Physical Cash Handover Notes
              </label>
              <textarea
                rows={3}
                value={croRemarks}
                onChange={(e) => setCroRemarks(e.target.value)}
                placeholder="Mention any borrower discrepancies, center recovery highlights, or bundle packing details..."
                className="w-full p-3.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#D4AF37] resize-none font-medium leading-relaxed"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                This declaration will be permanently recorded and verified by the Branch Manager.
              </p>
            </div>

            {/* Submission Actions */}
            <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100">
              <div className="text-xs text-slate-600 flex items-center gap-2">
                <Lock size={15} className="text-emerald-700 shrink-0" />
                <span className="font-manrope tabular-nums">
                  Physical Cash: <strong className="text-slate-900">₹{physicalCashTotal.toLocaleString('en-IN')}</strong> + UPI: <strong className="text-blue-700">₹{upiAmount.toLocaleString('en-IN')}</strong> = Total <strong className="text-emerald-800">₹{(physicalCashTotal + upiAmount).toLocaleString('en-IN')}</strong>
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDenominations({ ...EMPTY_DENOMINATIONS });
                    setCroRemarks('');
                    setCentersCovered('');
                    setUpiCount(0);
                    setUpiAmount(0);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Reset Counts
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Send size={14} className="text-[#D4AF37]" />
                  <span>{isSubmitting ? 'Submitting...' : 'Submit EOD to Branch Manager'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* ── 3. BRANCH MANAGER VERIFICATION QUEUE ── */}
      {activeTab === 'bm_verifications' && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-1">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] font-manrope">
                Pending CRO End of Day Cash Submissions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect physical currency notes handed over by CROs before depositing into the branch safe vault.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold font-manrope tabular-nums">
              {pendingBMQueue.length} Awaiting Verification
            </span>
          </div>

          {pendingBMQueue.length === 0 ? (
            <div className="py-14 text-center text-slate-400 flex flex-col items-center justify-center gap-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/70 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 size={24} />
              </div>
              <h4 className="text-sm font-bold text-[#0B1F3A]">
                All CRO End of Day Settlements Verified
              </h4>
              <p className="text-xs text-slate-500 max-w-sm">
                No CRO settlements are pending physical cash verification in this branch.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {pendingBMQueue.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200/90 hover:border-[#D4AF37]/60 p-5 sm:p-6 transition-all shadow-xs flex flex-col gap-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center font-bold text-xs shrink-0">
                        {item.agentName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm sm:text-base font-extrabold text-[#0B1F3A]">{item.agentName}</h4>
                          <span className="text-[10.5px] font-manrope tabular-nums px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                            {item.agentId}
                          </span>
                          <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
                            {item.agentRole}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 font-manrope tabular-nums">
                          {item.branchName} • Handover Time: {item.displayTime}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold border border-amber-200 flex items-center gap-1.5">
                        <Clock size={12} className="text-amber-600" />
                        <span>Pending BM Verification</span>
                      </span>
                    </div>
                  </div>

                  {/* Notes Breakdown Chips */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF8F3]/60 p-3.5 rounded-2xl border border-[#E6D5A7]/50 text-xs">
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        ₹500 Notes
                      </span>
                      <span className="text-sm font-extrabold text-[#0B1F3A] mt-0.5 block font-manrope tabular-nums">
                        {item.denominations.notes500 || 0} notes (₹{((item.denominations.notes500 || 0) * 500).toLocaleString('en-IN')})
                      </span>
                    </div>

                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        ₹200 Notes
                      </span>
                      <span className="text-sm font-extrabold text-[#0B1F3A] mt-0.5 block font-manrope tabular-nums">
                        {item.denominations.notes200 || 0} notes (₹{((item.denominations.notes200 || 0) * 200).toLocaleString('en-IN')})
                      </span>
                    </div>

                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        ₹100 Notes
                      </span>
                      <span className="text-sm font-extrabold text-[#0B1F3A] mt-0.5 block font-manrope tabular-nums">
                        {item.denominations.notes100 || 0} notes (₹{((item.denominations.notes100 || 0) * 100).toLocaleString('en-IN')})
                      </span>
                    </div>

                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        ₹50 Notes
                      </span>
                      <span className="text-sm font-extrabold text-[#0B1F3A] mt-0.5 block font-manrope tabular-nums">
                        {item.denominations.notes50 || 0} notes (₹{((item.denominations.notes50 || 0) * 50).toLocaleString('en-IN')})
                      </span>
                    </div>
                  </div>

                  {/* Summary row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div className="text-xs space-y-0.5">
                      <p className="text-slate-600 font-manrope tabular-nums">
                        Physical Cash: <strong className="text-[#0B1F3A]">₹{item.physicalCashTotal.toLocaleString('en-IN')}</strong> | Digital UPI: <strong className="text-blue-700">₹{item.systemDigitalAmount.toLocaleString('en-IN')}</strong>
                      </p>
                      <p className="text-slate-500 italic text-[11px]">
                        CRO Remarks: "{item.croRemarks || 'No issues reported.'}"
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleOpenPDFPreview(item)}
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="View PDF"
                      >
                        <Eye size={13} />
                        <span>Preview PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setInspectModal({ isOpen: true, record: item, bmRemarks: 'Physical notes verified and accepted into safe vault.', safeLocker: 'Main Safe Vault Locker #01', actionType: 'VERIFY' })}
                        className="h-9 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <ShieldCheck size={14} />
                        <span>Inspect &amp; Deposit to Safe</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setInspectModal({ isOpen: true, record: item, bmRemarks: 'Cash count mismatch observed. Please recount physical bundle.', safeLocker: '', actionType: 'REJECT' })}
                        className="h-9 px-3 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <XCircle size={13} />
                        <span>Reject / Recount</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── 4. ADMIN & BM AUDIT ARCHIVE REGISTER ── */}
      {(activeTab === 'admin_audit' || isAdmin) && (
        <div className="flex flex-col gap-5">
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[138px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-sans leading-tight">
                  Physical Cash in Safes
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200/80">
                  <Banknote size={16} />
                </div>
              </div>
              <div className="my-2.5">
                <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
                  ₹{adminKPIs.totalPhysicalCash.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="truncate">Verified in branch lockers</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[138px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-sans leading-tight">
                  Digital UPI Collections
                </span>
                <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#8A6A16] flex items-center justify-center shrink-0 border border-[#E6D5A7]">
                  <QrCode size={16} />
                </div>
              </div>
              <div className="my-2.5">
                <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
                  ₹{adminKPIs.totalDigital.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                <span className="truncate">Direct account deposits</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[138px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-sans leading-tight">
                  ₹500 Notes in Vaults
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200/80">
                  <Layers size={16} />
                </div>
              </div>
              <div className="my-2.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
                  {adminKPIs.notes500Total.toLocaleString('en-IN')}
                </span>
                <span className="text-xs font-semibold text-slate-500">Notes</span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span className="truncate font-manrope tabular-nums">
                  Vault value: ₹{(adminKPIs.notes500Total * 500).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[138px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-sans leading-tight">
                  Settlements Audit Status
                </span>
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] flex items-center justify-center shrink-0 border border-slate-200">
                  <ShieldCheck size={16} />
                </div>
              </div>
              <div className="my-2.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
                  {adminKPIs.verifiedCount}
                </span>
                <span className="text-xs font-semibold text-slate-500 font-manrope tabular-nums">
                  / {adminKPIs.verifiedCount + adminKPIs.pendingCount} Verified
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    adminKPIs.pendingCount > 0 ? 'bg-amber-500' : 'bg-[#0B1F3A]'
                  }`}
                />
                <span className="truncate font-manrope tabular-nums">
                  {adminKPIs.pendingCount} pending BM verification
                </span>
              </div>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Left: Search & Date Scope */}
            <div className="flex items-center gap-2.5 flex-wrap flex-1">
              <div className="relative flex-1 sm:max-w-xs min-w-[210px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ref, officer, branch, or locker..."
                  className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white text-xs text-[#0B1F3A] focus:outline-none transition-all placeholder:text-slate-400 font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/70 transition-colors cursor-pointer"
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setDateScope('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    dateScope === 'all'
                      ? 'bg-[#0B1F3A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  All Dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter(getTodayLocalISO());
                    setDateScope('selected');
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    dateScope === 'selected' && dateFilter === getTodayLocalISO()
                      ? 'bg-[#0B1F3A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Today
                </button>
              </div>

              <div className="inline-flex items-center gap-1.5">
                <Calendar size={14} className="text-[#D4AF37] shrink-0" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value);
                    setDateScope('selected');
                  }}
                  className={`h-9 px-2.5 rounded-xl border text-xs font-semibold font-manrope tabular-nums focus:outline-none transition-all cursor-pointer ${
                    dateScope === 'selected'
                      ? 'bg-[#FAF8F3] border-[#D4AF37] text-[#0B1F3A] ring-2 ring-[#D4AF37]/20'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
                  }`}
                  title="Filter settlements by exact date"
                />
              </div>
            </div>

            {/* Right: Branch Filter, Status Filter, Reset & Count */}
            <div className="flex items-center gap-2 flex-wrap">
              {isAdmin && (
                <div className="relative">
                  <select
                    value={selectedBranchFilter}
                    onChange={(e) => setSelectedBranchFilter(e.target.value)}
                    className="appearance-none h-9 pl-3 pr-8 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer max-w-[200px] truncate transition-all"
                  >
                    <option value="all">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              )}

              <div className="relative">
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as 'all' | 'VERIFIED' | 'PENDING_BRANCH_MANAGER' | 'REJECTED'
                    )
                  }
                  className="appearance-none h-9 pl-3 pr-8 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer transition-all"
                >
                  <option value="all">All Status</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="PENDING_BRANCH_MANAGER">Pending BM</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
              </div>

              {hasActiveRegisterFilters && (
                <button
                  type="button"
                  onClick={resetRegisterFilters}
                  className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  title="Reset all EOD filters"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              )}

              <span className="text-xs text-slate-500 font-medium pl-1 hidden sm:inline font-manrope tabular-nums">
                Showing <strong className="text-[#0B1F3A] font-bold">{filteredRegisterSettlements.length}</strong> of{' '}
                {baseRegisterSettlements.length} records
              </span>
            </div>
          </div>

          {/* Settlements Data Table */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            {/* Banner Header */}
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-[#D4AF37]/75">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
                  {isAdmin
                    ? 'Executive Multi-Branch EOD Audit Register'
                    : isBranchManager
                    ? 'Verified Safe Vault Archive'
                    : 'My Past EOD Settlements'}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-300 font-medium font-manrope tabular-nums">
                  Showing <strong className="text-[#F5D061]">{filteredRegisterSettlements.length}</strong> of{' '}
                  {baseRegisterSettlements.length} records
                </span>
                <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-emerald-300 text-[11px] font-semibold border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>Denomination Verified</span>
                </div>
              </div>
            </div>

            {filteredRegisterSettlements.length === 0 ? (
              <div className="p-12 text-center flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/70 flex items-center justify-center mb-3">
                  <Banknote size={22} className="text-[#0B1F3A]" />
                </div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">No EOD cash settlements found</h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  No daily cash settlements match the selected branch, date, or status criteria.
                </p>
                {hasActiveRegisterFilters && (
                  <button
                    type="button"
                    onClick={resetRegisterFilters}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto w-full custom-scrollbar">
                  <table className="w-full text-left border-collapse text-xs min-w-[980px] font-sans">
                    <thead>
                      <tr className="border-b border-[#E6D5A7]/60 bg-[#FAF8F3] text-[#7A5A0B] font-semibold text-[11px] uppercase tracking-[0.06em] select-none whitespace-nowrap">
                        <th className="py-3.5 px-4">Settlement Ref</th>
                        <th className="py-3.5 px-4">Date &amp; Officer</th>
                        <th className="py-3.5 px-4">Branch</th>
                        <th className="py-3.5 px-4">Denomination Mix</th>
                        <th className="py-3.5 px-4 text-right">Physical Cash</th>
                        <th className="py-3.5 px-4 text-right">Digital UPI</th>
                        <th className="py-3.5 px-4 text-center">Status</th>
                        <th className="py-3.5 px-4">Verification</th>
                        <th className="py-3.5 px-4 text-center">Official PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                      {filteredRegisterSettlements.map((r, idx) => (
                        <tr
                          key={r.id}
                          className={`transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                          }`}
                        >
                          <td className="py-3.5 px-4 font-manrope tabular-nums font-bold text-[#0B1F3A] whitespace-nowrap">
                            {r.id}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-bold text-[#0B1F3A]">{r.agentName}</div>
                            <div className="text-[11px] text-slate-400 font-manrope tabular-nums">
                              {r.displayTime}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 font-semibold whitespace-nowrap">
                            {r.branchName.split('-')[0].trim()}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap font-manrope tabular-nums">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold border border-emerald-200 whitespace-nowrap">
                                500×{r.denominations.notes500 || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-800 text-[10px] font-bold border border-orange-200 whitespace-nowrap">
                                200×{r.denominations.notes200 || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-bold border border-indigo-200 whitespace-nowrap">
                                100×{r.denominations.notes100 || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-bold border border-teal-200 whitespace-nowrap">
                                50×{r.denominations.notes50 || 0}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-[#0B1F3A] font-manrope tabular-nums whitespace-nowrap">
                            ₹{r.physicalCashTotal.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right font-manrope tabular-nums text-blue-700 font-bold whitespace-nowrap">
                            ₹{r.systemDigitalAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {r.status === 'VERIFIED' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 size={11} />
                                <span>Verified</span>
                              </span>
                            ) : r.status === 'REJECTED' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <XCircle size={11} />
                                <span>Rejected</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <Clock size={11} />
                                <span>Pending BM</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {r.verifiedBy ? (
                              <div>
                                <span className="font-bold text-[#0B1F3A] block">
                                  {r.verifiedBy.userName}
                                </span>
                                <span className="text-[10.5px] text-slate-400 block font-manrope tabular-nums">
                                  {r.safeBoxReference || 'Safe Vault'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Awaiting Inspection</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenPDFPreview(r)}
                                className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] transition-colors cursor-pointer inline-flex items-center justify-center"
                                title="Preview Official PDF"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => generateEODSettlementPDF(r)}
                                className="h-8 w-8 rounded-lg bg-[#0B1F3A] hover:bg-[#163864] text-[#F5D061] transition-colors cursor-pointer inline-flex items-center justify-center"
                                title="Download PDF Document"
                              >
                                <Download size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-5 py-3 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-manrope tabular-nums">
                  <span>
                    Showing <strong className="text-[#0B1F3A]">{filteredRegisterSettlements.length}</strong> of{' '}
                    <strong className="text-[#0B1F3A]">{baseRegisterSettlements.length}</strong> settlements
                  </span>
                  <span className="text-slate-500 font-medium">
                    Physical Cash:{' '}
                    <strong className="text-[#0B1F3A]">
                      ₹
                      {filteredRegisterSettlements
                        .reduce((acc, r) => acc + r.physicalCashTotal, 0)
                        .toLocaleString('en-IN')}
                    </strong>{' '}
                    • Digital UPI:{' '}
                    <strong className="text-blue-700">
                      ₹
                      {filteredRegisterSettlements
                        .reduce((acc, r) => acc + r.systemDigitalAmount, 0)
                        .toLocaleString('en-IN')}
                    </strong>{' '}
                    • Combined:{' '}
                    <strong className="text-emerald-700">
                      ₹
                      {filteredRegisterSettlements
                        .reduce((acc, r) => acc + r.physicalCashTotal + r.systemDigitalAmount, 0)
                        .toLocaleString('en-IN')}
                    </strong>
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── 5. BRANCH MANAGER VERIFICATION & SAFE DEPOSIT MODAL (PORTALED) ── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {inspectModal.isOpen && inspectModal.record && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Branch Manager Cash Verification Modal"
                onClick={() =>
                  setInspectModal({
                    isOpen: false,
                    record: null,
                    bmRemarks: '',
                    safeLocker: '',
                    actionType: 'VERIFY',
                  })
                }
                className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[90dvh] flex flex-col border border-slate-200/90 overflow-hidden text-[#0B1F3A] cursor-default"
                >
                  {/* Modal Header */}
                  <div
                    className={`px-5 sm:px-6 py-4 text-white flex items-center justify-between shrink-0 ${
                      inspectModal.actionType === 'VERIFY'
                        ? 'bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75'
                        : 'bg-gradient-to-r from-rose-800 to-rose-700 border-b-2 border-rose-400/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/10 text-[#F5D061] flex items-center justify-center shrink-0">
                        <ShieldCheck size={20} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                          {inspectModal.actionType === 'VERIFY'
                            ? 'Verify Physical Currency & Deposit to Safe Vault'
                            : 'Reject Cash Settlement for Recount'}
                        </h3>
                        <p className="text-xs text-white/80 font-manrope tabular-nums truncate">
                          Settlement Ref: {inspectModal.record.id} • {inspectModal.record.agentName}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setInspectModal({
                          isOpen: false,
                          record: null,
                          bmRemarks: '',
                          safeLocker: '',
                          actionType: 'VERIFY',
                        })
                      }
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                    >
                      <X size={17} />
                    </button>
                  </div>

                  {/* Modal Content */}
                  <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
                    {/* Physical Denominations Review Grid */}
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                        Currency Notes Handed Over by CRO
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs bg-[#FAF8F3]/60 p-3.5 rounded-2xl border border-[#E6D5A7]/50">
                        <div className="bg-white p-2.5 rounded-xl border border-slate-200 text-center">
                          <span className="text-[10px] font-bold text-emerald-800 block">₹500 Notes</span>
                          <strong className="text-base font-extrabold text-[#0B1F3A] block font-manrope tabular-nums">
                            {inspectModal.record.denominations.notes500 || 0}
                          </strong>
                          <span className="text-[10px] text-slate-500 font-manrope tabular-nums block">
                            = ₹{((inspectModal.record.denominations.notes500 || 0) * 500).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="bg-white p-2.5 rounded-xl border border-slate-200 text-center">
                          <span className="text-[10px] font-bold text-orange-800 block">₹200 Notes</span>
                          <strong className="text-base font-extrabold text-[#0B1F3A] block font-manrope tabular-nums">
                            {inspectModal.record.denominations.notes200 || 0}
                          </strong>
                          <span className="text-[10px] text-slate-500 font-manrope tabular-nums block">
                            = ₹{((inspectModal.record.denominations.notes200 || 0) * 200).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="bg-white p-2.5 rounded-xl border border-slate-200 text-center">
                          <span className="text-[10px] font-bold text-indigo-800 block">₹100 Notes</span>
                          <strong className="text-base font-extrabold text-[#0B1F3A] block font-manrope tabular-nums">
                            {inspectModal.record.denominations.notes100 || 0}
                          </strong>
                          <span className="text-[10px] text-slate-500 font-manrope tabular-nums block">
                            = ₹{((inspectModal.record.denominations.notes100 || 0) * 100).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="bg-white p-2.5 rounded-xl border border-slate-200 text-center">
                          <span className="text-[10px] font-bold text-teal-800 block">₹50 Notes</span>
                          <strong className="text-base font-extrabold text-[#0B1F3A] block font-manrope tabular-nums">
                            {inspectModal.record.denominations.notes50 || 0}
                          </strong>
                          <span className="text-[10px] text-slate-500 font-manrope tabular-nums block">
                            = ₹{((inspectModal.record.denominations.notes50 || 0) * 50).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Total Cash and Variance Summary */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 font-bold block">Total Physical Cash Handover:</span>
                        <strong className="text-base font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
                          ₹{inspectModal.record.physicalCashTotal.toLocaleString('en-IN')}
                        </strong>
                      </div>

                      <div className="text-right">
                        <span className="text-slate-500 font-bold block">Reconciliation Status:</span>
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full text-[11px] font-manrope tabular-nums">
                          <CheckCircle2 size={12} />
                          {inspectModal.record.variance === 0
                            ? 'Exact Match (Balanced)'
                            : `Variance: ₹${inspectModal.record.variance.toLocaleString('en-IN')}`}
                        </span>
                      </div>
                    </div>

                    {/* CRO Comments */}
                    <div className="text-xs bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-700">
                      <span className="font-bold text-slate-500 block mb-0.5">CRO Submitted Remarks:</span>
                      <p className="italic">"{inspectModal.record.croRemarks}"</p>
                    </div>

                    {/* Safe Locker Vault Selection (For Verification) */}
                    {inspectModal.actionType === 'VERIFY' && (
                      <div>
                        <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
                          Target Branch Safe Vault Locker Reference
                        </label>
                        <input
                          type="text"
                          value={inspectModal.safeLocker}
                          onChange={(e) => setInspectModal((prev) => ({ ...prev, safeLocker: e.target.value }))}
                          placeholder="e.g. Main Safe Vault Locker #01"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#D4AF37]"
                          required
                        />
                      </div>
                    )}

                    {/* Manager Verification Remarks */}
                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
                        {inspectModal.actionType === 'VERIFY'
                          ? 'Branch Manager Physical Inspection Remarks'
                          : 'Reason for Rejection / Recount Notes'}
                      </label>
                      <textarea
                        rows={2}
                        value={inspectModal.bmRemarks}
                        onChange={(e) => setInspectModal((prev) => ({ ...prev, bmRemarks: e.target.value }))}
                        className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#D4AF37] resize-none font-medium"
                        required
                      />
                    </div>
                  </div>

                  {/* Modal Actions */}
                  <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex items-center justify-end gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setInspectModal({
                          isOpen: false,
                          record: null,
                          bmRemarks: '',
                          safeLocker: '',
                          actionType: 'VERIFY',
                        })
                      }
                      className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmBMAction}
                      className={`px-5 py-2 rounded-xl text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors cursor-pointer ${
                        inspectModal.actionType === 'VERIFY'
                          ? 'bg-emerald-700 hover:bg-emerald-800'
                          : 'bg-rose-700 hover:bg-rose-800'
                      }`}
                    >
                      {inspectModal.actionType === 'VERIFY' ? (
                        <>
                          <ShieldCheck size={15} />
                          <span>Verify &amp; Accept to Safe Vault</span>
                        </>
                      ) : (
                        <>
                          <XCircle size={15} />
                          <span>Confirm Rejection</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ── 6. OFFICIAL PDF PREVIEW MODAL (PORTALED) ── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {pdfPreview.isOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Official EOD PDF Preview Modal"
                className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm"
                onMouseDown={closePdfPreview}
              >
                <motion.div
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="bg-white border border-slate-200/90 rounded-3xl w-[min(96vw,840px)] h-[88dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white/10 text-[#F5D061] flex items-center justify-center shrink-0">
                        <FileText size={17} />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-white truncate">{pdfPreview.title}</h4>
                        <span className="text-[11px] text-slate-300">Official EOD Safe Handover Document</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {pdfPreview.url && (
                        <a
                          href={pdfPreview.url}
                          download="EOD_Settlement.pdf"
                          className="px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C49E2F] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Download size={13} />
                          <span>Download</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={closePdfPreview}
                        className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                      >
                        <X size={17} />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 bg-slate-100">
                    {pdfPreview.url ? (
                      <iframe src={pdfPreview.url} className="w-full h-full border-0" title="PDF Document" />
                    ) : (
                      <div className="flex items-center justify-center h-full text-slate-500 text-xs">
                        Generating official document preview...
                      </div>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

export default EODSettlementPanel;
