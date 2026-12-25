// ──────────────────────────────────────────────────
// Golden Leaf Finance — Credit Manager Dashboard Overview
// ULTRA-PREMIUM FINANCIAL SAAS OPERATIONAL DASHBOARD
// PDF Scope: 1. Customer Verification  2. KYC Verification
//            3. Document Verification  4. Loan Recommendation
//            5. Customer Approval
// Workflow: Customer Relationship Officer (CRO) → Credit Manager → Branch Manager → Loan Disbursement
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, ShieldCheck, FileCheck, TrendingUp, CheckCircle2,
  Clock, Search, ArrowRight, X, AlertCircle, Eye, Download,
  Building, Phone, MapPin, DollarSign, Calendar,
  FileText, Check, AlertTriangle, ChevronRight, ChevronDown, UserCheck,
  RefreshCw, Image as ImageIcon, CheckCircle,
  ZoomIn, ZoomOut, RotateCw, ExternalLink
} from 'lucide-react';
import {
  creditManagerService,
  createPdfCompliantDocuments,
  getCreditManagerRejectionDetails,
  isCreditManagerRejected,
  matchBranchId,
  type CreditApplicant,
  type VerificationDocument
} from '../../services/creditManagerService';
import { refreshMonitoringDataFromCloud } from '../../services/monitoringDataService';
import { useUIStore, useAuthStore } from '../../store';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { Avatar } from '../../components/ui/Avatar';
import { parseEditableNumber } from '../../utils/numericInput';

type FilterStage =
  | 'all'
  | 'customer_verification'
  | 'kyc_verification'
  | 'doc_verification'
  | 'loan_recommendation'
  | 'customer_approval'
  | 'rejected';

export const CreditDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { addToast, selectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const activeBranchId = selectedBranchId || currentUser?.customClaims?.branchId || null;

  const [allApplicants, setAllApplicants] = useState<CreditApplicant[]>(() => {
    try {
      return creditManagerService.getApplicants();
    } catch {
      return [];
    }
  });
  const applicants = useMemo(() => {
    if (!activeBranchId || activeBranchId === 'all') return allApplicants;
    return allApplicants.filter((app) => matchBranchId(activeBranchId, app.branchId));
  }, [allApplicants, activeBranchId]);

  const activeApplicants = useMemo(
    () => applicants.filter((app) => !isCreditManagerRejected(app)),
    [applicants]
  );

  const rejectedApplicants = useMemo(
    () => applicants.filter((app) => isCreditManagerRejected(app)),
    [applicants]
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStage, setFilterStage] = useState<FilterStage>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedApplicant, setSelectedApplicant] = useState<CreditApplicant | null>(null);
  const [detailsApplicant, setDetailsApplicant] = useState<CreditApplicant | null>(null);

  const selectedApplicantRef = useRef(selectedApplicant);
  selectedApplicantRef.current = selectedApplicant;
  const detailsApplicantRef = useRef(detailsApplicant);
  detailsApplicantRef.current = detailsApplicant;

  // In-drawer action states
  const [activeActionStage, setActiveActionStage] = useState<
    'view' | 'customer_verify' | 'kyc_verify' | 'loan_recommend' | 'customer_approve'
  >('view');
  const [actionRemarks, setActionRemarks] = useState('');
  const [recAmount, setRecAmount] = useState<number | ''>('');
  const [recTenor, setRecTenor] = useState<number | ''>(25);

  const loadData = useCallback((silent = false) => {
    if (!silent) setIsLoading(true);
    setLoadError(null);
    try {
      const list = creditManagerService.getApplicants();
      setAllApplicants([...list]);
      if (selectedApplicantRef.current) {
        const updated = list.find((a) => a.id === selectedApplicantRef.current?.id);
        if (updated) setSelectedApplicant(updated);
      }
      if (detailsApplicantRef.current) {
        const updated = list.find((a) => a.id === detailsApplicantRef.current?.id);
        if (updated) setDetailsApplicant(updated);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load verification records');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
    const syncCloud = () => {
      void Promise.allSettled([
        refreshMonitoringDataFromCloud(false),
        creditManagerService.syncFromSupabase(),
      ]).then(() => loadData(true));
    };
    syncCloud();
    const unsubscribe = creditManagerService.subscribe(() => {
      loadData(true);
    });
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'glf_credit_manager_applicants_v5' || e.key === 'glf_collection_groups_master') {
        creditManagerService.reloadFromStorage();
        loadData(true);
      }
    };
    const handleCustomUpdate = () => {
      loadData(true);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('glf_credit_manager_updated', handleCustomUpdate);
    window.addEventListener('glf-collection-groups-updated', handleCustomUpdate);
    window.addEventListener('glf-customers-updated', handleCustomUpdate);
    window.addEventListener('glf-loans-updated', handleCustomUpdate);
    window.addEventListener('focus', syncCloud);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('glf_credit_manager_updated', handleCustomUpdate);
      window.removeEventListener('glf-collection-groups-updated', handleCustomUpdate);
      window.removeEventListener('glf-customers-updated', handleCustomUpdate);
      window.removeEventListener('glf-loans-updated', handleCustomUpdate);
      window.removeEventListener('focus', syncCloud);
    };
  }, [loadData]);

  // Document Lightbox preview state
  const [previewDocument, setPreviewDocument] = useState<{
    title: string;
    url: string;
    fileName?: string;
    docName?: string;
    customerName?: string;
    status?: string;
  } | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [previewRotation, setPreviewRotation] = useState<number>(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewDocument) {
        setPreviewDocument(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDocument]);


  // ──────────────────────────────────────────────────
  // 5 STRICT PDF-SUPPORTED OPERATIONAL COUNTS (Calculated dynamically)
  // ──────────────────────────────────────────────────
  const counts = useMemo(() => {
    const pendingCustomer = activeApplicants.filter((a) => a.customerVerificationStatus === 'Pending').length;
    const pendingKyc = activeApplicants.filter((a) => a.kycStatus === 'Pending').length;
    const pendingDocs = activeApplicants.filter(
      (a) => a.documentStatus === 'Pending' || a.documentStatus === 'Incomplete'
    ).length;
    const pendingRecommend = activeApplicants.filter((a) => a.recommendationStatus === 'Pending').length;
    const pendingApproval = activeApplicants.filter(
      (a) => a.finalApprovalStatus === 'Pending' && a.recommendationStatus === 'Approved'
    ).length;

    // Applications currently requiring Credit Manager action
    const creditManagerActive = activeApplicants.filter(
      (a) =>
        a.branchManagerApprovalStatus === 'Not Reached' &&
        (a.customerVerificationStatus === 'Pending' ||
          a.kycStatus === 'Pending' ||
          a.documentStatus === 'Pending' ||
          a.documentStatus === 'Incomplete' ||
          a.recommendationStatus === 'Pending' ||
          a.finalApprovalStatus === 'Pending')
    ).length;

    const branchManagerPending = activeApplicants.filter(
      (a) => a.branchManagerApprovalStatus === 'Pending'
    ).length;

    const readyForDisbursement = activeApplicants.filter(
      (a) => a.branchManagerApprovalStatus === 'Approved'
    ).length;

    return {
      pendingCustomer,
      pendingKyc,
      pendingDocs,
      pendingRecommend,
      pendingApproval,
      creditManagerActive,
      branchManagerPending,
      readyForDisbursement,
      rejected: rejectedApplicants.length,
      total: activeApplicants.filter(
        (a) =>
          a.customerVerificationStatus === 'Pending' ||
          a.kycStatus === 'Pending' ||
          a.documentStatus === 'Pending' ||
          a.documentStatus === 'Incomplete' ||
          a.recommendationStatus === 'Pending' ||
          (a.finalApprovalStatus === 'Pending' && a.recommendationStatus === 'Approved')
      ).length,
    };
  }, [activeApplicants, rejectedApplicants.length]);

  // ──────────────────────────────────────────────────
  // QUEUE FILTERING & SEARCH
  // ──────────────────────────────────────────────────
  const filteredApplicants = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    if (filterStage === 'rejected') {
      return rejectedApplicants.filter((app) => {
        if (!q) return true;
        const rej = getCreditManagerRejectionDetails(app);
        return (
          app.customerName.toLowerCase().includes(q) ||
          app.customerId.toLowerCase().includes(q) ||
          app.id.toLowerCase().includes(q) ||
          (app.groupName || '').toLowerCase().includes(q) ||
          (app.centerName || '').toLowerCase().includes(q) ||
          rej.reason.toLowerCase().includes(q) ||
          rej.rejectedStage.toLowerCase().includes(q)
        );
      });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    return activeApplicants.filter((app) => {
      const rawDate = app.appliedDate || (app as any).appliedAt || (app as any).createdAt || (app as any).submittedAt || '';
      if (rawDate) {
        const parsed = new Date(rawDate);
        if (!Number.isNaN(parsed.getTime())) {
          const localYmd = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
          const now = new Date();
          const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          if (localYmd !== todayYmd && !String(rawDate).startsWith(todayStr)) {
            return false;
          }
        }
      }

      const isStillPending =
        app.customerVerificationStatus === 'Pending' ||
        app.kycStatus === 'Pending' ||
        app.documentStatus === 'Pending' ||
        app.documentStatus === 'Incomplete' ||
        app.recommendationStatus === 'Pending' ||
        (app.finalApprovalStatus === 'Pending' && app.recommendationStatus === 'Approved');
      if (!isStillPending) return false;

      const matchesSearch =
        !q ||
        app.customerName.toLowerCase().includes(q) ||
        app.customerId.toLowerCase().includes(q) ||
        app.id.toLowerCase().includes(q) ||
        (app.groupName || '').toLowerCase().includes(q) ||
        (app.centerName || '').toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (filterStage === 'customer_verification') return app.customerVerificationStatus === 'Pending';
      if (filterStage === 'kyc_verification') return app.kycStatus === 'Pending';
      if (filterStage === 'doc_verification')
        return app.documentStatus === 'Pending' || app.documentStatus === 'Incomplete';
      if (filterStage === 'loan_recommendation') return app.recommendationStatus === 'Pending';
      if (filterStage === 'customer_approval')
        return app.finalApprovalStatus === 'Pending' && app.recommendationStatus === 'Approved';

      return true;
    });
  }, [activeApplicants, rejectedApplicants, searchQuery, filterStage]);

  // Bucket filtered applicants by Collection Group (collapsed by default; open on click)
  const groupedApplicants = useMemo(() => {
    const IGNORED_GROUP_LABELS = new Set([
      '',
      '-',
      '—',
      'assigned center',
      'direct division',
      'unassigned',
      'unassigned group',
      'group',
    ]);

    const resolveGroupMeta = (app: CreditApplicant) => {
      const candidates = [app.groupName, app.centerName]
        .map((v) => String(v || '').trim())
        .filter((v) => !IGNORED_GROUP_LABELS.has(v.toLowerCase()));

      let code = '';
      let displayName = '';

      for (const raw of candidates) {
        const codeMatch = /\b(GRP-[A-Z0-9]+|CTR-[A-Z0-9]+)\b/i.exec(raw);
        if (codeMatch && !code) {
          code = codeMatch[1].toUpperCase();
        }
        const stripped = raw
          .replace(/\b(GRP-[A-Z0-9]+|CTR-[A-Z0-9]+)\b/i, '')
          .replace(/^[\s\-—:(]+/, '')
          .replace(/[\s)]+$/, '')
          .trim();
        if (stripped && !IGNORED_GROUP_LABELS.has(stripped.toLowerCase()) && !displayName) {
          displayName = stripped.toUpperCase();
        }
      }

      if (!displayName && code) {
        displayName = code;
      }
      if (!displayName) {
        displayName = 'INDIVIDUAL / UNASSIGNED GROUP';
      }

      const key = code || displayName.toLowerCase();
      return { key, code, displayName };
    };

    const buckets = new Map<
      string,
      {
        key: string;
        code: string;
        displayName: string;
        members: CreditApplicant[];
        totalLoanAmount: number;
        pendingCmCount: number;
      }
    >();

    for (const app of filteredApplicants) {
      const meta = resolveGroupMeta(app);
      const existing = buckets.get(meta.key);
      const needsCmAction =
        app.customerVerificationStatus === 'Pending' ||
        app.kycStatus === 'Pending' ||
        app.documentStatus === 'Pending' ||
        app.documentStatus === 'Incomplete' ||
        app.recommendationStatus === 'Pending' ||
        app.finalApprovalStatus === 'Pending';

      if (existing) {
        existing.members.push(app);
        existing.totalLoanAmount += Number(app.loanAmount || 0);
        if (needsCmAction) existing.pendingCmCount += 1;
        if (!existing.code && meta.code) existing.code = meta.code;
        if (existing.displayName === existing.code && meta.displayName !== meta.code) {
          existing.displayName = meta.displayName;
        }
      } else {
        buckets.set(meta.key, {
          key: meta.key,
          code: meta.code,
          displayName: meta.displayName,
          members: [app],
          totalLoanAmount: Number(app.loanAmount || 0),
          pendingCmCount: needsCmAction ? 1 : 0,
        });
      }
    }

    return Array.from(buckets.values());
  }, [filteredApplicants]);

  const toggleGroupExpanded = (groupKey: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  // Helper to determine the applicant's current active workflow stage
  const getActiveStage = (app: CreditApplicant) => {
    if (isCreditManagerRejected(app)) {
      const rej = getCreditManagerRejectionDetails(app);
      return {
        stage: `Rejected (${rej.rejectedStage})`,
        color: 'rose',
        actionLabel: 'View Rejection',
        actionType: 'view' as const,
        route: null,
        bgBadge: 'bg-rose-50/90 text-rose-700 border-rose-200/90',
        btnBg: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
      };
    }
    if (app.customerVerificationStatus === 'Pending') {
      return {
        stage: 'Customer Verification',
        color: 'blue',
        actionLabel: 'Verify Customer',
        actionType: 'customer_verify' as const,
        route: '/verification/customer',
        bgBadge: 'bg-blue-50/90 text-blue-700 border-blue-200/90',
        btnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
      };
    }
    if (app.kycStatus === 'Pending') {
      return {
        stage: 'KYC Verification',
        color: 'amber',
        actionLabel: 'Verify KYC',
        actionType: 'kyc_verify' as const,
        route: '/verification/kyc',
        bgBadge: 'bg-amber-50/90 text-amber-800 border-amber-200/90',
        btnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
      };
    }
    if (app.documentStatus === 'Pending' || app.documentStatus === 'Incomplete') {
      return {
        stage: 'Document Verification',
        color: 'purple',
        actionLabel: 'Verify Documents',
        actionType: 'view' as const,
        route: '/verification/docs',
        bgBadge: 'bg-purple-50/90 text-purple-700 border-purple-200/90',
        btnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
      };
    }
    if (app.recommendationStatus === 'Pending') {
      return {
        stage: 'Loan Recommendation',
        color: 'indigo',
        actionLabel: 'Review Recommendation',
        actionType: 'loan_recommend' as const,
        route: '/verification/recommend',
        bgBadge: 'bg-indigo-50/90 text-indigo-700 border-indigo-200/90',
        btnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
      };
    }
    if (app.finalApprovalStatus === 'Pending') {
      return {
        stage: 'Customer Approval',
        color: 'emerald',
        actionLabel: 'Approve Customer',
        actionType: 'customer_approve' as const,
        route: '/verification/approval',
        bgBadge: 'bg-emerald-50/90 text-emerald-800 border-emerald-200/90',
        btnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
      };
    }
    if (app.branchManagerApprovalStatus === 'Pending') {
      return {
        stage: 'Branch Manager',
        color: 'slate',
        actionLabel: 'View Details',
        actionType: 'view' as const,
        route: null,
        bgBadge: 'bg-slate-100 text-slate-700 border-slate-200/90',
        btnBg: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs'
      };
    }
    if (app.branchManagerApprovalStatus === 'Approved' && app.adminApprovalStatus !== 'Approved' && app.adminApprovalStatus !== 'Rejected') {
      return {
        stage: 'Admin Approval & TXN',
        color: 'amber',
        actionLabel: 'View Details',
        actionType: 'view' as const,
        route: null,
        bgBadge: 'bg-amber-50/90 text-amber-800 border-amber-200/90',
        btnBg: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs'
      };
    }
    if (app.adminApprovalStatus === 'Approved') {
      return {
        stage: 'Disbursed & Active',
        color: 'emerald',
        actionLabel: 'View Details',
        actionType: 'view' as const,
        route: null,
        bgBadge: 'bg-emerald-50/90 text-emerald-700 border-emerald-200/90',
        btnBg: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs'
      };
    }
    return {
      stage: 'Completed',
      color: 'slate',
      actionLabel: 'View Details',
      actionType: 'view' as const,
      route: null,
      bgBadge: 'bg-slate-100 text-slate-700 border-slate-200/90',
      btnBg: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs'
    };
  };

  // Helper to format Aadhaar cleanly (masking unformatted strings consistently)
  const formatAadhaar = (val?: string) => {
    if (!val) return '—';
    if (val.startsWith('XXXX-XXXX-')) return val;
    const clean = val.replace(/[\s-]+/g, '');
    if (clean.length >= 4) {
      return `XXXX-XXXX-${clean.slice(-4)}`;
    }
    return val;
  };

  // Helper to format text with clean Title Case
  const formatCapitalize = (str?: string) => {
    if (!str) return '—';
    return str.replace(/\b\w/g, (c) => c.toUpperCase());
  };

  // Helper for 4-digit grouped spaced Aadhaar number
  const formatAadhaarSpaced = (val?: string) => {
    if (!val) return '—';
    const clean = val.replace(/\s+/g, '');
    if (clean.length === 12) {
      return `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8)}`;
    }
    return clean.replace(/(\d{4})/g, '$1 ').trim();
  };

  // Helper for address formatting with clean spacing after commas and proper capitalization
  const formatAddressClean = (addr?: string, city?: string) => {
    if (!addr) return city || '—';
    const parts = addr.split(',').map((s) => s.trim()).filter(Boolean);
    const formatted = parts.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(', ');
    return city ? `${formatted}, ${city}` : formatted;
  };

  // Helper for clean phone number formatting
  const formatPhoneNumber = (phone?: string) => {
    if (!phone) return '—';
    const clean = phone.replace(/[^\d]/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
    }
    return `+91 ${phone.replace(/\s+/g, ' ').trim()}`;
  };

  // Helper for customer initials avatar
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  // Open drawer with optional immediate action mode
  const openApplicantDrawer = (
    app: CreditApplicant,
    action: 'view' | 'customer_verify' | 'kyc_verify' | 'loan_recommend' | 'customer_approve' = 'view'
  ) => {
    setSelectedApplicant(app);
    setActiveActionStage(action);
    setActionRemarks('');
    setRecAmount(app.loanAmount);
    setRecTenor(app.tenorWeeks);
  };

  // ──────────────────────────────────────────────────
  // IN-DRAWER ACTIONS (Connected to creditManagerService)
  // ──────────────────────────────────────────────────
  const handleCustomerVerify = (status: 'Verified' | 'Rejected') => {
    if (!selectedApplicant) return;
    if (status === 'Rejected' && !actionRemarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for customer rejection.' });
      return;
    }
    const managerName = currentUser?.displayName || 'Credit Manager';
    creditManagerService.updateCustomerVerification(
      selectedApplicant.id,
      status,
      actionRemarks || 'Customer profile & residence verified.',
      managerName
    );
    addToast({
      type: status === 'Verified' ? 'success' : 'error',
      title: `Customer ${status}`,
      message: `${selectedApplicant.customerName}'s customer verification marked as ${status}.`,
    });
    setActiveActionStage('view');
    loadData(true);
  };

  const handleKycVerify = (status: 'Verified' | 'Rejected') => {
    if (!selectedApplicant) return;
    if (status === 'Rejected' && !actionRemarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for KYC rejection.' });
      return;
    }
    const managerName = currentUser?.displayName || 'Credit Manager';
    creditManagerService.updateKycVerification(
      selectedApplicant.id,
      status,
      actionRemarks || 'Aadhaar, PAN & Digital KYC records validated.',
      managerName
    );
    addToast({
      type: status === 'Verified' ? 'success' : 'error',
      title: `KYC ${status}`,
      message: `${selectedApplicant.customerName}'s Digital KYC marked as ${status}.`,
    });
    setActiveActionStage('view');
    loadData(true);
  };

  const handleToggleDoc = (docId: string, status: 'verified' | 'rejected' | 'pending') => {
    if (!selectedApplicant) return;
    creditManagerService.updateDocumentStatus(selectedApplicant.id, docId, status);
    addToast({
      type: status === 'verified' ? 'success' : 'warning',
      title: 'Document Updated',
      message: `Document status set to ${status.toUpperCase()}.`,
    });
    loadData(true);
  };

  const handleLoanRecommend = (status: 'Approved' | 'Rejected') => {
    if (!selectedApplicant) return;
    if (!actionRemarks.trim()) {
      addToast({ type: 'warning', title: 'Notes Required', message: 'Please enter recommendation notes.' });
      return;
    }
    const managerName = currentUser?.displayName || 'Credit Manager';
    creditManagerService.updateLoanRecommendation(
      selectedApplicant.id,
      status,
      actionRemarks,
      recAmount || selectedApplicant.loanAmount,
      recTenor || selectedApplicant.tenorWeeks,
      managerName
    );
    addToast({
      type: status === 'Approved' ? 'success' : 'error',
      title: `Recommendation ${status}`,
      message: `Loan recommendation for ${selectedApplicant.customerName} marked as ${status}.`,
    });
    setActiveActionStage('view');
    loadData(true);
  };

  const handleCustomerApproval = (status: 'Approved' | 'Rejected') => {
    if (!selectedApplicant) return;
    if (status === 'Rejected' && !actionRemarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please enter remarks for rejection.' });
      return;
    }
    const managerName = currentUser?.displayName || 'Credit Manager';
    creditManagerService.finalizeCustomerApproval(
      selectedApplicant.id,
      status,
      actionRemarks || 'Customer approved by Credit Manager for Branch Manager review.',
      managerName
    );
    addToast({
      type: status === 'Approved' ? 'success' : 'error',
      title: `Customer ${status}`,
      message: status === 'Approved'
        ? `${selectedApplicant.customerName} approved. Moved to Branch Manager queue.`
        : `${selectedApplicant.customerName} rejected.`,
    });
    setActiveActionStage('view');
    loadData(true);
  };

  return (
    <div className="space-y-5 font-body pb-14 max-w-full overflow-x-hidden">
      {/* ────────────────────────────────────────────────────────── */}
      {/* 1. CLEAN LIGHT EXECUTIVE HEADER                           */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight">
            Credit Manager Dashboard
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Customer, KYC, Document Verification, Loan Recommendation &amp; Approval
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <BranchSwitchPill allowAllForAdmin />
          <div className="h-9 bg-white px-3.5 rounded-xl border border-slate-200/90 text-xs text-slate-600 hidden md:inline-flex items-center gap-2 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              Credit Manager:{' '}
              <strong className="text-[#0B1F3A] font-semibold capitalize">
                {currentUser?.displayName || 'Credit Manager'}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => loadData(false)}
            title="Refresh Data"
            className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-600 hover:text-[#0B1F3A] flex items-center justify-center border border-slate-200/90 transition-colors cursor-pointer shadow-2xs"
          >
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            onClick={() => navigate('/verification/customer')}
            className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer inline-flex items-center gap-2"
          >
            <UserCheck size={14} className="text-[#E5C158]" />
            <span>Open Verifications</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 2. WORKFLOW STEPPER PIPELINE (Clean 4-Column Strip)       */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-[0_2px_10px_rgba(11,31,58,0.04)]">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {/* Step 01: CRO Intake */}
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 min-w-0">
            <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-600 flex items-center justify-center text-[11px] font-bold font-manrope tabular-nums shrink-0 shadow-2xs">
              01
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#0B1F3A] block truncate">CRO Intake</span>
              <span className="text-[11px] text-slate-500 font-medium block truncate mt-0.5">
                Application Intake
              </span>
            </div>
          </div>

          {/* Step 02: Credit Manager (Active Stage) */}
          <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#D4AF37]/70 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-full bg-[#0B1F3A] text-[#F5D77F] flex items-center justify-center text-[11px] font-bold font-manrope tabular-nums shrink-0">
                02
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#0B1F3A] truncate">Credit Manager</span>
                  <span className="text-[9.5px] bg-[#0B1F3A] text-[#F5D77F] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider shrink-0">
                    Active
                  </span>
                </div>
                <span className="text-[11px] text-[#8C6808] font-medium block truncate mt-0.5 font-manrope tabular-nums">
                  {counts.creditManagerActive} awaiting action
                </span>
              </div>
            </div>
            <span className="bg-white border border-[#E6D5A7] text-[#8C6808] font-manrope tabular-nums font-bold text-xs px-2 py-0.5 rounded-full shrink-0">
              {counts.creditManagerActive}
            </span>
          </div>

          {/* Step 03: Branch Manager */}
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 min-w-0">
            <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-600 flex items-center justify-center text-[11px] font-bold font-manrope tabular-nums shrink-0 shadow-2xs">
              03
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#0B1F3A] block truncate">Branch Manager</span>
              <span className="text-[11px] text-slate-500 font-medium block truncate mt-0.5 font-manrope tabular-nums">
                Final Sanction ({counts.branchManagerPending})
              </span>
            </div>
          </div>

          {/* Step 04: Loan Disbursement */}
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 min-w-0">
            <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-600 flex items-center justify-center text-[11px] font-bold font-manrope tabular-nums shrink-0 shadow-2xs">
              04
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#0B1F3A] block truncate">Loan Disbursement</span>
              <span className="text-[11px] text-slate-500 font-medium block truncate mt-0.5 font-manrope tabular-nums">
                Disbursement Ready ({counts.readyForDisbursement})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 3. FIVE UNIFORM OPERATIONAL KPI CARDS                     */}
      {/* ────────────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200/90 p-4 min-h-[126px] animate-pulse space-y-3">
              <div className="h-3.5 bg-slate-200 rounded w-2/3" />
              <div className="h-7 bg-slate-200 rounded w-1/3" />
              <div className="h-3 bg-slate-200 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[
            {
              id: 'customer_verification' as const,
              label: 'Customer Verification',
              count: counts.pendingCustomer,
              caption: 'Awaiting customer review',
              icon: Users,
              iconWrap: 'bg-blue-50 text-blue-600',
              dotColor: 'bg-blue-500',
            },
            {
              id: 'kyc_verification' as const,
              label: 'KYC Verification',
              count: counts.pendingKyc,
              caption: 'Awaiting KYC review',
              icon: ShieldCheck,
              iconWrap: 'bg-amber-50 text-amber-600',
              dotColor: 'bg-amber-500',
            },
            {
              id: 'doc_verification' as const,
              label: 'Document Verification',
              count: counts.pendingDocs,
              caption: 'Awaiting document check',
              icon: FileCheck,
              iconWrap: 'bg-purple-50 text-purple-600',
              dotColor: 'bg-purple-500',
            },
            {
              id: 'loan_recommendation' as const,
              label: 'Loan Recommendation',
              count: counts.pendingRecommend,
              caption: 'Awaiting recommendation',
              icon: TrendingUp,
              iconWrap: 'bg-indigo-50 text-indigo-600',
              dotColor: 'bg-indigo-500',
            },
            {
              id: 'customer_approval' as const,
              label: 'Customer Approval',
              count: counts.pendingApproval,
              caption: 'Awaiting final approval',
              icon: CheckCircle2,
              iconWrap: 'bg-emerald-50 text-emerald-600',
              dotColor: 'bg-emerald-500',
            },
          ].map((card) => {
            const Icon = card.icon;
            const isSelected = filterStage === card.id;
            return (
              <div
                key={card.id}
                onClick={() => setFilterStage((prev) => (prev === card.id ? 'all' : card.id))}
                className={`min-h-[126px] rounded-2xl p-4 sm:p-4.5 border shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#0B1F3A]/40 bg-[#FAF8F3]/60 ring-1 ring-[#0B1F3A]/10'
                    : 'bg-white border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-500 leading-snug">
                    {card.label}
                  </span>
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconWrap}`}>
                    <Icon size={17} />
                  </div>
                </div>
                <p className="font-manrope tabular-nums text-[28px] font-bold text-[#0B1F3A] leading-none my-2">
                  {card.count}
                </p>
                <p className="text-[11.5px] text-slate-500 font-medium leading-tight flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${card.dotColor}`} />
                  <span className="truncate">{card.caption}</span>
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* 4. CREDIT MANAGER WORK QUEUE (Clean Light + Zero-Clip)    */}
      {/* ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Light Executive Queue Header */}
        <div className="px-5 py-4 bg-white border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-[15px] text-[#0B1F3A]">
              Verification &amp; Approval Queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Operational queue for Customer Verification, KYC, Documents, Recommendation &amp; Approval
            </p>
          </div>

          <div className="relative w-full sm:w-72 shrink-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search group, customer name, ID, loan ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50/70 border border-slate-200/90 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Queue Stage Filter Pills (Sub-bar) */}
        <div className="bg-slate-50/70 border-b border-slate-200/80 px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { id: 'all' as const, label: 'All', count: counts.total },
              { id: 'customer_verification' as const, label: 'Customer', count: counts.pendingCustomer },
              { id: 'kyc_verification' as const, label: 'KYC', count: counts.pendingKyc },
              { id: 'doc_verification' as const, label: 'Docs', count: counts.pendingDocs },
              { id: 'loan_recommendation' as const, label: 'Recommend', count: counts.pendingRecommend },
              { id: 'customer_approval' as const, label: 'Approval', count: counts.pendingApproval },
              { id: 'rejected' as const, label: 'Rejection List', count: counts.rejected },
            ].map((chip) => {
              const isSelected = filterStage === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterStage(chip.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-white border border-slate-200/80 text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums font-bold ${
                      isSelected
                        ? 'bg-[#D4AF37]/20 text-[#F5D77F]'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="font-manrope tabular-nums text-xs text-slate-500 font-medium hidden sm:inline">
            {filterStage === 'rejected' ? (
              <>
                Showing <strong className="text-rose-700 font-bold">{filteredApplicants.length}</strong> of{' '}
                <strong className="text-[#0B1F3A] font-bold">{rejectedApplicants.length}</strong> rejected{' '}
                {rejectedApplicants.length === 1 ? 'application' : 'applications'}
              </>
            ) : (
              <>
                Showing <strong className="text-[#0B1F3A] font-bold">{groupedApplicants.length}</strong>{' '}
                {groupedApplicants.length === 1 ? 'group' : 'groups'} (
                <strong className="text-[#0B1F3A] font-bold">{filteredApplicants.length}</strong> of{' '}
                <strong className="text-[#0B1F3A] font-bold">{activeApplicants.length}</strong>{' '}
                {activeApplicants.length === 1 ? 'applicant' : 'applicants'})
              </>
            )}
          </span>
        </div>

        {/* Error State */}
        {loadError && (
          <div className="p-10 text-center space-y-3 bg-rose-50/40">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-500 mx-auto flex items-center justify-center">
              <AlertCircle size={20} />
            </div>
            <p className="font-display text-sm font-bold text-[#0B1F3A]">{loadError}</p>
            <button
              type="button"
              onClick={() => loadData()}
              className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loading State */}
        {isLoading && !loadError && (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Queue List / Dedicated Rejection List */}
        {!isLoading && !loadError && (
          <div>
            {filterStage === 'rejected' ? (
              filteredApplicants.length === 0 ? (
                <div className="py-14 text-center text-xs text-slate-500 space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                    <FileText size={20} />
                  </div>
                  <p className="font-display text-sm font-bold text-[#0B1F3A]">
                    No rejected applications
                  </p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    Applications rejected by the Credit Manager will appear here with complete history, rejection reason, and date.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left text-xs font-body border-collapse min-w-[920px]">
                    <thead className="bg-rose-50/70 border-b border-rose-200/80 text-[10.5px] font-bold text-rose-800 uppercase tracking-[0.07em] whitespace-nowrap">
                      <tr>
                        <th className="py-3 px-5 text-left">Customer Details</th>
                        <th className="py-3 px-4 text-left">Application ID</th>
                        <th className="py-3 px-4 text-left">Rejected Stage</th>
                        <th className="py-3 px-4 text-left">Rejection Reason</th>
                        <th className="py-3 px-4 text-left">Rejected Date</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredApplicants.map((app) => {
                        const rej = getCreditManagerRejectionDetails(app);
                        return (
                          <tr
                            key={app.id}
                            onClick={() => setDetailsApplicant(app)}
                            className="bg-white hover:bg-rose-50/40 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-5 align-middle whitespace-nowrap">
                              <div className="font-display font-bold text-[13px] text-[#0B1F3A]">{app.customerName}</div>
                              <div className="text-[11px] text-slate-500 font-manrope tabular-nums mt-0.5">
                                {app.customerId} · {app.phone || '—'} · {app.groupName || app.centerName}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-[#0B1F3A] border border-slate-200/80">
                                {app.id}
                              </span>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                ₹{Number(app.loanAmount || 0).toLocaleString('en-IN')} · {app.loanProduct}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                                Rejected ({rej.rejectedStage})
                              </span>
                            </td>
                            <td className="py-3.5 px-4 align-middle max-w-[280px]">
                              <p className="text-xs font-medium text-rose-900 line-clamp-2" title={rej.reason}>
                                {rej.reason}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                              <div className="font-manrope tabular-nums font-semibold text-slate-700">{rej.rejectedDate}</div>
                              <div className="text-[10.5px] text-slate-500">by {rej.rejectedBy}</div>
                            </td>
                            <td className="py-3.5 px-5 text-right align-middle whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailsApplicant(app);
                                }}
                                className="h-8 px-3 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                              >
                                <Eye size={13} />
                                <span>History</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : groupedApplicants.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500 space-y-2.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                  <FileText size={20} />
                </div>
                <p className="font-display text-sm font-bold text-[#0B1F3A]">
                  No pending verification in this queue
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  There are currently no applicant records requiring action for the selected filter or search query.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {groupedApplicants.map((grp) => {
                  const isExpanded = Boolean(expandedGroups[grp.key]);
                  return (
                    <div key={grp.key} className="bg-white">
                      {/* Clickable Group Summary Row */}
                      <button
                        type="button"
                        onClick={() => toggleGroupExpanded(grp.key)}
                        aria-expanded={isExpanded}
                        className={`w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isExpanded
                            ? 'bg-[#FAF8F3] border-b border-amber-200/60'
                            : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                              isExpanded
                                ? 'bg-[#0B1F3A] text-[#D4AF37] border-[#0B1F3A]'
                                : 'bg-slate-100 text-[#0B1F3A] border-slate-200'
                            }`}
                          >
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              {grp.code && grp.code !== grp.displayName && (
                                <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-[#D4AF37] font-mono text-[10.5px] font-bold tracking-wide shrink-0">
                                  {grp.code}
                                </span>
                              )}
                              <span className="font-display font-bold text-sm text-[#0B1F3A] tracking-tight truncate">
                                {grp.displayName}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {isExpanded ? 'Tap to collapse group members' : 'Tap group to view enrolled members'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[#0B1F3A] text-[11px] font-bold font-manrope tabular-nums inline-flex items-center gap-1.5">
                            <Users size={12} className="text-[#9A7209]" />
                            {grp.members.length} {grp.members.length === 1 ? 'Member' : 'Members'}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#0B1F3A] text-[11px] font-bold font-manrope tabular-nums">
                            ₹{grp.totalLoanAmount.toLocaleString('en-IN')}
                          </span>
                          {grp.pendingCmCount > 0 ? (
                            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold font-manrope tabular-nums">
                              {grp.pendingCmCount} Pending
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                              All CM Verified
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Expanded Group Members Table (Only rendered when this group is opened) */}
                      {isExpanded && (
                        <div className="overflow-x-auto custom-scrollbar bg-slate-50/40 border-t border-slate-100">
                          <table className="w-full text-left text-xs font-body border-collapse min-w-[980px]">
                            <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] whitespace-nowrap">
                              <tr>
                                <th className="py-3 px-5 text-left">Applicant &amp; Center</th>
                                <th className="py-3 px-4 text-left">Loan Summary</th>
                                <th className="py-3 px-4 text-left">Customer &amp; KYC</th>
                                <th className="py-3 px-4 text-left">Documents</th>
                                <th className="py-3 px-4 text-left">Current Stage</th>
                                <th className="py-3 px-5 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {grp.members.map((app) => {
                                const activeInfo = getActiveStage(app);
                                const verifiedDocs = app.documents.filter((d) => d.status === 'verified').length;
                                const initials =
                                  (app.customerName || 'AP')
                                    .trim()
                                    .split(/\s+/)
                                    .slice(0, 2)
                                    .map((part) => part[0]?.toUpperCase() || '')
                                    .join('') || 'AP';

                                return (
                                  <tr
                                    key={app.id}
                                    onClick={() => setDetailsApplicant(app)}
                                    className="bg-white hover:bg-[#FAF8F3]/80 transition-colors group cursor-pointer"
                                  >
                                    {/* 1. Applicant & Center */}
                                    <td className="py-4 px-5 align-middle whitespace-nowrap">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-xl bg-[#0B1F3A]/8 border border-[#0B1F3A]/15 text-[#0B1F3A] font-display font-extrabold text-xs flex items-center justify-center shrink-0 tracking-wide">
                                          {initials}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="font-display font-bold text-[13px] text-[#0B1F3A] group-hover:text-[#9A7209] transition-colors capitalize truncate max-w-[165px]">
                                              {app.customerName}
                                            </span>
                                            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono tabular-nums font-semibold text-[10px] border border-slate-200/80 shrink-0">
                                              {app.customerId}
                                            </span>
                                          </div>
                                          <div
                                            className="text-[11px] text-slate-500 font-manrope tabular-nums truncate max-w-[240px] mt-0.5"
                                            title={`${app.centerName}${app.groupName ? ` · ${app.groupName}` : ''}`}
                                          >
                                            {app.centerName} · {app.appliedDate}
                                          </div>
                                        </div>
                                      </div>
                                    </td>

                                    {/* 2. Loan Summary */}
                                    <td className="py-4 px-4 align-middle whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        <span className="font-manrope font-extrabold text-[13.5px] text-[#0B1F3A] tabular-nums">
                                          ₹{app.loanAmount.toLocaleString('en-IN')}
                                        </span>
                                        <span className="text-[10px] font-mono tabular-nums text-slate-500 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/70">
                                          {app.id}
                                        </span>
                                      </div>
                                      <div
                                        className="text-[11px] text-slate-500 mt-0.5 font-manrope tabular-nums max-w-[260px] truncate"
                                        title={`${app.loanProduct}${app.proposedEmi ? ` · ₹${app.proposedEmi.toLocaleString('en-IN')}/wk` : ''}`}
                                      >
                                        {app.loanProduct}
                                        {app.proposedEmi ? ` · ₹${app.proposedEmi.toLocaleString('en-IN')}/wk` : ''}
                                      </div>
                                    </td>

                                    {/* 3. Customer & KYC */}
                                    <td className="py-4 px-4 align-middle whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                                            app.customerVerificationStatus === 'Verified'
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : app.customerVerificationStatus === 'Rejected'
                                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                                              : 'bg-amber-50 text-amber-800 border-amber-200'
                                          }`}
                                        >
                                          {app.customerVerificationStatus === 'Verified' ? (
                                            <Check size={10} className="stroke-[2.5]" />
                                          ) : app.customerVerificationStatus === 'Rejected' ? (
                                            <X size={10} className="stroke-[2.5]" />
                                          ) : (
                                            <Clock size={10} className="stroke-[2.5]" />
                                          )}
                                          <span>{app.customerVerificationStatus}</span>
                                        </span>
                                        {app.customerVerificationStatus === 'Verified' && app.customerVerifiedBy && (
                                          <span className="text-[11px] text-slate-500 font-medium">
                                            by {app.customerVerifiedBy.split(' ')[0]}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] font-manrope tabular-nums text-slate-500 mt-1 flex items-center gap-1.5">
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            app.kycStatus === 'Verified'
                                              ? 'bg-emerald-500'
                                              : app.kycStatus === 'Rejected'
                                              ? 'bg-rose-500'
                                              : 'bg-amber-500'
                                          }`}
                                        />
                                        <span>
                                          KYC: <strong className="font-semibold text-slate-700">{app.kycStatus}</strong> ·{' '}
                                          {formatAadhaar(app.aadhaarNumber)}
                                        </span>
                                      </div>
                                    </td>

                                    {/* 4. Documents */}
                                    <td className="py-4 px-4 align-middle whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                                          app.documentStatus === 'Verified'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : app.documentStatus === 'Rejected'
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}
                                      >
                                        <FileText size={10} className="stroke-[2.2]" />
                                        <span>{app.documentStatus}</span>
                                      </span>
                                      <div className="text-[11px] text-slate-500 font-manrope tabular-nums mt-1">
                                        {verifiedDocs} of {app.documents.length} Docs
                                      </div>
                                    </td>

                                    {/* 5. Current Workflow Stage */}
                                    <td className="py-4 px-4 align-middle whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap ${activeInfo.bgBadge}`}
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                                        <span>{activeInfo.stage}</span>
                                      </span>
                                    </td>

                                    {/* 6. Context-Specific Action */}
                                    <td className="py-4 px-5 text-right align-middle whitespace-nowrap">
                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (activeInfo.route) {
                                              navigate(`${activeInfo.route}?search=${encodeURIComponent(app.customerName)}`);
                                            } else {
                                              openApplicantDrawer(app, 'view');
                                            }
                                          }}
                                          className={`h-8 min-w-[164px] px-3.5 rounded-xl text-[11.5px] font-bold inline-flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-2xs ${
                                            activeInfo.route
                                              ? 'bg-[#0B1F3A] hover:bg-[#15345E] text-white'
                                              : 'bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200'
                                          }`}
                                          title={
                                            activeInfo.route
                                              ? `Go to ${activeInfo.stage} for ${app.customerName}`
                                              : `View details for ${app.customerName}`
                                          }
                                        >
                                          <span>{activeInfo.actionLabel}</span>
                                          <ArrowRight size={12} className="text-[#D4AF37] shrink-0" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setDetailsApplicant(app);
                                          }}
                                          className="h-8 w-8 rounded-xl bg-white hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200 transition-colors inline-flex items-center justify-center cursor-pointer shrink-0 shadow-2xs"
                                          title={`View ${app.customerName}'s Full Details`}
                                        >
                                          <Eye size={14} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 4.5 DEDICATED CUSTOMER DETAILS MODAL (OPENED BY EYE ICON)  */}
      {/* ────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {detailsApplicant && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailsApplicant(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-[min(96vw,1040px)] overflow-hidden font-body max-h-[92dvh] flex flex-col text-[#12233F]"
            >
              {/* Modal Header */}
              <div className="bg-gradient-to-r from-[#061224] via-[#0B1F3A] to-[#122A4E] px-5 py-3.5 sm:px-7 sm:py-4 flex items-center justify-between text-white border-b border-[#D4AF37]/35 flex-shrink-0 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-80 h-full bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

                <div className="flex items-center gap-3.5 sm:gap-4 relative z-10 min-w-0">
                  <Avatar name={detailsApplicant.customerName} size="lg" className="!rounded-2xl !w-12 !h-12 sm:!w-14 sm:!h-14 shadow-lg border-2 border-white/20 shrink-0" />

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-[9.5px] font-black uppercase tracking-wider text-[#D4AF37] px-2 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/30">
                        Customer Dossier
                      </span>
                      <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/30 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                        {getActiveStage(detailsApplicant).stage}
                      </span>
                    </div>

                    <h3 className="text-base sm:text-lg font-black text-white tracking-tight truncate leading-tight">
                      {detailsApplicant.customerName}
                    </h3>

                    <div className="text-xs text-slate-300 mt-1 flex items-center gap-2 flex-wrap font-sans">
                      <span className="bg-white/10 px-2 py-0.5 rounded-md text-[11px] font-mono text-[#F3D375] font-bold border border-white/10">
                        Cust ID: {detailsApplicant.customerId}
                      </span>
                      <span className="text-slate-500">•</span>
                      <span className="bg-white/10 px-2 py-0.5 rounded-md text-[11px] font-mono text-cyan-300 font-bold border border-white/10">
                        Loan ID: {detailsApplicant.id}
                      </span>
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-200 text-[11px] font-medium">
                        {detailsApplicant.branchId} • {detailsApplicant.centerName}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 relative z-10 shrink-0 ml-3">
                  <div className="hidden sm:flex flex-col items-end text-right">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Loan Request</span>
                    <span className="text-base sm:text-lg font-black text-[#F3D375] tabular-nums font-body leading-tight">
                      ₹{(detailsApplicant.loanAmount || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {detailsApplicant.tenorWeeks} wks @ ₹{(detailsApplicant.proposedEmi || 0).toLocaleString('en-IN')}/wk
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDetailsApplicant(null)}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer border border-white/15 active:scale-95 ml-1"
                    title="Close"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Status Progression Summary Bar */}
              <div className="bg-[#F8FAFC] border-b border-slate-200/90 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
                <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Verification Breakdown:
                </span>
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    detailsApplicant.customerVerificationStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    Profile: {detailsApplicant.customerVerificationStatus}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    detailsApplicant.kycStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    KYC: {detailsApplicant.kycStatus}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    detailsApplicant.documentStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    Docs: {detailsApplicant.documentStatus}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    detailsApplicant.recommendationStatus === 'Approved'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-blue-50 text-blue-800 border-blue-200'
                  }`}>
                    Rec: {detailsApplicant.recommendationStatus}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                    detailsApplicant.branchManagerApprovalStatus === 'Approved'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}>
                    BM: {detailsApplicant.branchManagerApprovalStatus}
                  </span>
                </div>
              </div>

              {/* Modal Body: 4 Structured Customer Detail Panels */}
              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar bg-[#F8FAFC]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Card 1: Personal & Contact Profile */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-blue-300 transition-all">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center shadow-2xs shrink-0">
                          <Users size={14} />
                        </div>
                        <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">
                          Personal & Contact Profile
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Profile Details</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Guardian / Spouse</span>
                        <strong className="text-slate-900 font-bold text-xs mt-0.5 block truncate capitalize">{formatCapitalize(detailsApplicant.fatherOrSpouseName)}</strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Primary Phone</span>
                        <strong className="text-slate-900 font-bold text-xs mt-0.5 block font-mono tabular-nums">{formatPhoneNumber(detailsApplicant.phone)}</strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Occupation</span>
                        <strong className="text-slate-900 font-bold text-xs mt-0.5 block truncate">{detailsApplicant.occupation}</strong>
                      </div>
                      <div className="bg-blue-50/60 p-2.5 rounded-xl border border-blue-200/80">
                        <span className="text-blue-700 text-[10px] block font-extrabold uppercase tracking-wider">Monthly Income</span>
                        <strong className="text-[#0B1F3A] text-xs font-black tabular-nums mt-0.5 block">₹{(detailsApplicant.monthlyIncome || 0).toLocaleString('en-IN')}</strong>
                      </div>
                      <div className="col-span-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Residence Address</span>
                        <p className="text-slate-800 font-semibold text-xs leading-snug mt-0.5 flex items-start gap-1.5">
                          <MapPin size={12} className="text-blue-600 shrink-0 mt-0.5" />
                          <span>{formatAddressClean(detailsApplicant.address, detailsApplicant.city)}</span>
                        </p>
                      </div>
                      {detailsApplicant.customerVerificationRemarks && (
                        <div className="col-span-2 bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200/80 text-[11px] text-emerald-900 font-medium">
                          <span className="font-bold">Verification Note:</span> {detailsApplicant.customerVerificationRemarks}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 2: Digital KYC & ID Verification */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-emerald-300 transition-all">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center shadow-2xs shrink-0">
                          <ShieldCheck size={14} />
                        </div>
                        <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">
                          Digital KYC & Identity Records
                        </span>
                      </div>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                        detailsApplicant.kycStatus === 'Verified'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}>
                        {detailsApplicant.kycStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Aadhaar Number</span>
                        <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tabular-nums tracking-wider">{formatAadhaarSpaced(detailsApplicant.aadhaarNumber)}</strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">PAN Number</span>
                        <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase">{detailsApplicant.panNumber?.toUpperCase() || '—'}</strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Voter ID</span>
                        <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase truncate">{detailsApplicant.voterId?.toUpperCase() || '—'}</strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Ration Card</span>
                        <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase truncate">{detailsApplicant.rationCard?.toUpperCase() || '—'}</strong>
                      </div>
                      <div className="col-span-2 bg-emerald-50/80 p-2.5 rounded-xl border border-emerald-200/80 flex items-center gap-2">
                        <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                        <span className="text-[11px] text-emerald-950 font-semibold leading-tight">
                          {detailsApplicant.kycRemarks || 'UIDAI biometric & photo match confirmed with 100% address alignment.'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Loan Details & Financial Terms */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-amber-300 transition-all">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/60 flex items-center justify-center shadow-2xs shrink-0">
                          <TrendingUp size={14} />
                        </div>
                        <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">
                          Loan Proposal & Financials
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Assessment</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                      <div className="bg-[#0B1F3A] text-white p-2.5 rounded-xl border border-slate-800 shadow-2xs">
                        <span className="text-slate-300 text-[9.5px] block font-extrabold uppercase tracking-wider">Requested Loan</span>
                        <strong className="text-sm sm:text-base font-black text-[#F3D375] tabular-nums mt-0.5 block leading-tight">
                          ₹{(detailsApplicant.loanAmount || 0).toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="bg-blue-50/70 p-2.5 rounded-xl border border-blue-200/80 shadow-2xs">
                        <span className="text-blue-700 text-[9.5px] block font-extrabold uppercase tracking-wider">Proposed Weekly EMI</span>
                        <strong className="text-sm sm:text-base font-black text-[#0B1F3A] tabular-nums mt-0.5 block leading-tight">
                          ₹{(detailsApplicant.proposedEmi || 0).toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Loan Product</span>
                        <strong className="text-slate-900 font-bold text-xs mt-0.5 block leading-snug truncate" title={detailsApplicant.loanProduct}>
                          {detailsApplicant.loanProduct}
                        </strong>
                      </div>
                      <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Tenor</span>
                        <strong className="text-slate-900 font-bold text-xs mt-0.5 block tabular-nums">{detailsApplicant.tenorWeeks} Weeks</strong>
                      </div>
                      <div className="col-span-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                        <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Loan Purpose</span>
                        <p className="text-slate-800 font-semibold text-xs leading-snug mt-0.5">{detailsApplicant.loanPurpose}</p>
                      </div>
                    </div>
                  </div>

                  {/* Card 4: Uploaded Verification Documents */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-purple-300 transition-all">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-purple-50 text-purple-600 border border-purple-200/60 flex items-center justify-center shadow-2xs shrink-0">
                          <FileCheck size={14} />
                        </div>
                        <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">
                          Uploaded Verification Documents
                        </span>
                      </div>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                        detailsApplicant.documentStatus === 'Verified'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-purple-50 text-purple-800 border-purple-200'
                      }`}>
                        {detailsApplicant.documentStatus}
                      </span>
                    </div>

                    <div className="space-y-1.5 mt-3">
                      {(detailsApplicant.documents && detailsApplicant.documents.length === 4
                        ? detailsApplicant.documents
                        : createPdfCompliantDocuments(detailsApplicant, detailsApplicant.documents || [])
                      ).map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between p-2 px-3 rounded-xl bg-slate-50/80 hover:bg-purple-50/30 border border-slate-200/80 text-xs transition-colors shadow-2xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="w-6 h-6 rounded-lg bg-purple-100/70 text-purple-700 flex items-center justify-center shrink-0">
                              <FileText size={12} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-extrabold text-slate-900 leading-tight truncate text-[11.5px]">{doc.name}</p>
                              <span className="text-[10px] text-slate-500 font-mono font-medium truncate block">{doc.fileName}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${
                              doc.status === 'verified'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : doc.status === 'rejected'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}>
                              {doc.status}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewZoom(1);
                                setPreviewRotation(0);
                                setPreviewDocument({
                                  title: `${detailsApplicant.customerName} • ${doc.name}`,
                                  url: doc.fileUrl || '',
                                  fileName: doc.fileName,
                                  docName: doc.name,
                                  customerName: detailsApplicant.customerName,
                                  status: doc.status,
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-blue-600 hover:text-white hover:bg-blue-600 border border-blue-200 transition-colors cursor-pointer flex items-center gap-1"
                              title="Preview Document"
                            >
                              <Eye size={11} />
                              <span>View</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="bg-white px-5 py-3 sm:px-6 sm:py-3.5 border-t border-slate-200/90 flex items-center justify-between flex-shrink-0">
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span>Applied: <strong className="font-mono text-slate-900 font-bold">{detailsApplicant.appliedDate}</strong></span>
                  <span className="text-slate-300">•</span>
                  <span>Center: <strong className="text-slate-900 font-semibold">{detailsApplicant.centerName}</strong></span>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailsApplicant;
                      setDetailsApplicant(null);
                      openApplicantDrawer(target, 'view');
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                  >
                    <span>Proceed to Verification File</span>
                    <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailsApplicant(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer border border-slate-300"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>,
          document.body
        )}
      </AnimatePresence>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 5. FULL DETAILS & ACTION DRAWER / MODAL                     */}
      {/* ────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {selectedApplicant && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedApplicant(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-slate-700/30 shadow-2xl w-[min(96vw,1060px)] overflow-hidden font-body max-h-[92dvh] flex flex-col text-[#12233F]"
            >
              {/* Drawer Header */}
              <div className="bg-gradient-to-r from-[#061224] via-[#0A1E38] to-[#122A4E] px-5 py-3 sm:px-6 sm:py-3.5 flex items-center justify-between text-white border-b border-[#D4AF37]/30 flex-shrink-0 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-80 h-full bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
                
                <div className="flex items-center gap-3.5 relative z-10 min-w-0">
                  {/* Customer Avatar */}
                  <Avatar name={selectedApplicant.customerName} size="md" className="!rounded-xl !w-11 !h-11 shadow-md border-2 border-white/20 shrink-0" />

                  <div className="min-w-0">
                    {/* Top Row: Title, Active Stage */}
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-black text-white tracking-wider uppercase font-body leading-tight">
                        Applicant Verification & Approval File
                      </h3>
                      <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-500/25 text-blue-200 border border-blue-400/35 shadow-2xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                        {getActiveStage(selectedApplicant).stage}
                      </span>
                    </div>

                    {/* Bottom Row: Customer Name, Cust ID, Loan ID, Branch */}
                    <div className="text-xs text-slate-300 mt-1 flex items-center gap-2 flex-wrap">
                      <span className="text-white font-extrabold text-sm sm:text-base tracking-wide leading-none">{selectedApplicant.customerName}</span>
                      <span className="text-slate-500">•</span>
                      <span className="bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-md text-[11px] text-slate-200 font-mono border border-white/10 flex items-center gap-1">
                        Cust ID: <strong className="text-[#F3D375] font-bold">{selectedApplicant.customerId}</strong>
                      </span>
                      <span className="text-slate-500">•</span>
                      <span className="bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-md text-[11px] text-slate-200 font-mono border border-white/10 flex items-center gap-1">
                        Loan ID: <strong className="text-cyan-300 font-bold">{selectedApplicant.id}</strong>
                      </span>
                      <span className="text-slate-500">•</span>
                      <span className="bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-md text-[11px] text-slate-200 border border-white/10 flex items-center gap-1">
                        Branch: <strong className="text-white font-bold">{selectedApplicant.branchId}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 relative z-10 shrink-0 ml-3">
                  {/* Direct Link to Stage Page */}
                  {getActiveStage(selectedApplicant).route && (
                    <button
                      type="button"
                      onClick={() => {
                        const stage = getActiveStage(selectedApplicant);
                        if (stage.route) {
                          setSelectedApplicant(null);
                          navigate(`${stage.route}?search=${encodeURIComponent(selectedApplicant.customerName)}`);
                        }
                      }}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer active:scale-95 border border-blue-400/30"
                      title={`Open full ${getActiveStage(selectedApplicant).stage} module`}
                    >
                      <span>Go to {getActiveStage(selectedApplicant).stage}</span>
                      <ExternalLink size={13} />
                    </button>
                  )}

                  {/* Loan Amount Preview Badge */}
                  <div className="hidden sm:flex flex-col items-end text-right">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Loan Request</span>
                    <span className="text-base sm:text-lg font-black text-[#F3D375] tabular-nums font-body leading-tight">
                      ₹{(selectedApplicant.loanAmount || 0).toLocaleString('en-IN')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedApplicant(null)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer border border-white/15 active:scale-95 ml-1"
                    title="Close"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Drawer Body */}
              <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar bg-[#F8FAFC]">
                {/* 1. Workflow Progression Stepper */}
                {(() => {
                  const isCreditDone =
                    selectedApplicant.customerVerificationStatus === 'Verified' &&
                    selectedApplicant.kycStatus === 'Verified' &&
                    selectedApplicant.documentStatus === 'Verified' &&
                    selectedApplicant.recommendationStatus === 'Approved';
                  const isBmApproved = selectedApplicant.branchManagerApprovalStatus === 'Approved';
                  const isBmActive = isCreditDone && !isBmApproved;

                  return (
                    <div className="px-4 py-2 rounded-xl bg-white border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">Current Stage:</span>
                        <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-blue-50 text-blue-800 border border-blue-200/90 shadow-2xs flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
                          {getActiveStage(selectedApplicant).stage}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-700 font-bold overflow-x-auto custom-scrollbar pb-1 sm:pb-0">
                        <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider mr-1">Pipeline:</span>
                        
                        {/* Step 1: Customer Relationship Officer (CRO) */}
                        <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold shrink-0">
                          <Check size={12} className="text-emerald-700 stroke-[2.5]" />
                          <span>Customer Relationship Officer (CRO)</span>
                        </div>
                        
                        <ChevronRight size={13} className="text-slate-400 shrink-0" />
                        
                        {/* Step 2: Credit Manager */}
                        {isCreditDone ? (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold shrink-0">
                            <Check size={12} className="text-emerald-700 stroke-[2.5]" />
                            <span>Credit Manager</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white font-extrabold text-[11px] shadow-xs shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                            <span>Credit Manager</span>
                          </div>
                        )}

                        <ChevronRight size={13} className="text-slate-400 shrink-0" />

                        {/* Step 3: Branch Manager */}
                        {isBmApproved ? (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold shrink-0">
                            <Check size={12} className="text-emerald-700 stroke-[2.5]" />
                            <span>Branch Manager</span>
                          </div>
                        ) : isBmActive ? (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white font-extrabold text-[11px] shadow-xs shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                            <span>Branch Manager</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-bold shrink-0">
                            <span>Branch Manager</span>
                          </div>
                        )}

                        <ChevronRight size={13} className="text-slate-400 shrink-0" />

                        {/* Step 4: Disbursement */}
                        <div className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                          isBmApproved
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}>
                          <span>Disbursement</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 2. Four Information Panels (Balanced 2x2 Grid with Distinct SaaS Colors & High-Contrast Text) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Panel A: Customer Profile & Residence */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-blue-300 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center shadow-2xs shrink-0">
                            <Users size={13} />
                          </div>
                          <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">Customer Profile & Residence</span>
                        </div>
                        <span
                          className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                            selectedApplicant.customerVerificationStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : selectedApplicant.customerVerificationStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {selectedApplicant.customerVerificationStatus === 'Verified' ? <Check size={11} className="stroke-[2.5]" /> : <Clock size={11} className="stroke-[2.5]" />}
                          <span>{selectedApplicant.customerVerificationStatus}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Guardian</span>
                          <strong className="text-slate-900 font-bold text-xs mt-0.5 block truncate capitalize">{formatCapitalize(selectedApplicant.fatherOrSpouseName)}</strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Contact Number</span>
                          <strong className="text-slate-900 font-bold text-xs mt-0.5 block font-mono tabular-nums">{formatPhoneNumber(selectedApplicant.phone)}</strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Occupation</span>
                          <strong className="text-slate-900 font-bold text-xs mt-0.5 block truncate">{selectedApplicant.occupation}</strong>
                        </div>
                        <div className="bg-blue-50/60 p-2.5 rounded-xl border border-blue-200/80">
                          <span className="text-blue-700 text-[10px] block font-extrabold uppercase tracking-wider">Monthly Income</span>
                          <strong className="text-[#0B1F3A] text-xs font-black tabular-nums mt-0.5 block font-body">₹{(selectedApplicant.monthlyIncome || 0).toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="col-span-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Residence Address</span>
                          <p className="text-slate-800 font-semibold text-xs leading-snug mt-0.5 flex items-start gap-1.5">
                            <MapPin size={12} className="text-blue-600 shrink-0 mt-0.5" />
                            <span>{formatAddressClean(selectedApplicant.address, selectedApplicant.city)}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Panel B: Digital KYC Information */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-emerald-300 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center shadow-2xs shrink-0">
                            <ShieldCheck size={13} />
                          </div>
                          <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">Digital KYC Records</span>
                        </div>
                        <span
                          className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                            selectedApplicant.kycStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : selectedApplicant.kycStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {selectedApplicant.kycStatus === 'Verified' ? <Check size={11} className="stroke-[2.5]" /> : <Clock size={11} className="stroke-[2.5]" />}
                          <span>{selectedApplicant.kycStatus}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Aadhaar Number</span>
                          <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tabular-nums tracking-wider">{formatAadhaarSpaced(selectedApplicant.aadhaarNumber)}</strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">PAN Number</span>
                          <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase">{selectedApplicant.panNumber?.toUpperCase() || '—'}</strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Voter ID</span>
                          <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase truncate">{selectedApplicant.voterId?.toUpperCase() || '—'}</strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Ration Card</span>
                          <strong className="font-mono text-slate-900 font-bold text-xs mt-0.5 block tracking-wider uppercase truncate">{selectedApplicant.rationCard?.toUpperCase() || '—'}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="text-[10.5px] text-emerald-900 font-semibold bg-emerald-50/90 p-2 rounded-xl border border-emerald-200/90 mt-2.5 flex items-center gap-2 shadow-2xs">
                      <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                      <p className="leading-tight">{selectedApplicant.kycRemarks || 'UIDAI biometric & photo match confirmed with 100% address alignment.'}</p>
                    </div>
                  </div>

                  {/* Panel C: Document Audit Checklist */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-purple-300 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-purple-50 text-purple-600 border border-purple-200/60 flex items-center justify-center shadow-2xs shrink-0">
                            <FileCheck size={13} />
                          </div>
                          <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">Document Verification</span>
                        </div>
                        <span
                          className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                            selectedApplicant.documentStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-purple-50 text-purple-800 border border-purple-200'
                          }`}
                        >
                          {selectedApplicant.documentStatus === 'Verified' ? <Check size={11} className="stroke-[2.5]" /> : <Clock size={11} className="stroke-[2.5]" />}
                          <span>{selectedApplicant.documentStatus}</span>
                        </span>
                      </div>

                      <div className="space-y-1.5 mt-3">
                        {(selectedApplicant.documents && selectedApplicant.documents.length === 4
                          ? selectedApplicant.documents
                          : createPdfCompliantDocuments(selectedApplicant, selectedApplicant.documents || [])
                        ).map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between p-2 px-3 rounded-xl bg-slate-50/80 hover:bg-purple-50/30 border border-slate-200/80 text-xs transition-colors shadow-2xs"
                          >
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                setPreviewZoom(1);
                                setPreviewRotation(0);
                                setPreviewDocument({
                                  title: `${selectedApplicant.customerName} • ${doc.name}`,
                                  url: doc.fileUrl || '',
                                  fileName: doc.fileName,
                                  docName: doc.name,
                                  customerName: selectedApplicant.customerName,
                                  status: doc.status,
                                });
                              }}
                              className="flex items-center gap-2.5 min-w-0 cursor-pointer group flex-1"
                              title="Click to view document image"
                            >
                              <div className="w-6 h-6 rounded-lg bg-purple-100/70 text-purple-700 flex items-center justify-center shrink-0 group-hover:bg-[#0B1F3A] group-hover:text-white transition-colors">
                                <Eye size={12} />
                              </div>
                              <div className="min-w-0">
                                <p className="font-extrabold text-slate-900 leading-tight truncate text-[11.5px] group-hover:text-blue-600 transition-colors">{doc.name}</p>
                                <span className="text-[10px] text-slate-500 font-mono font-medium truncate block">{doc.fileName}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `${selectedApplicant.customerName} • ${doc.name}`,
                                    url: doc.fileUrl || '',
                                    fileName: doc.fileName,
                                    docName: doc.name,
                                    customerName: selectedApplicant.customerName,
                                    status: doc.status,
                                  });
                                }}
                                className="px-2 py-1 rounded-lg text-[10.5px] font-bold text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-200/80 transition-colors cursor-pointer flex items-center gap-1"
                                title="View Document Image"
                              >
                                <Eye size={12} />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleDoc(doc.id, doc.status === 'verified' ? 'pending' : 'verified')}
                                className={`px-3 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition-all shrink-0 shadow-2xs flex items-center gap-1.5 active:scale-95 ${
                                  doc.status === 'verified'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                                }`}
                              >
                                {doc.status === 'verified' ? (
                                  <>
                                    <Check size={11} className="stroke-[2.5]" />
                                    <span>Verified</span>
                                  </>
                                ) : (
                                  <span>Mark Verified</span>
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Panel D: Loan Information & Recommendation */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:border-amber-300 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/60 flex items-center justify-center shadow-2xs shrink-0">
                            <TrendingUp size={13} />
                          </div>
                          <span className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider">Loan Details & Recommendation</span>
                        </div>
                        <span
                          className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                            selectedApplicant.recommendationStatus === 'Approved'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {selectedApplicant.recommendationStatus === 'Approved' ? <Check size={11} className="stroke-[2.5]" /> : <Clock size={11} className="stroke-[2.5]" />}
                          <span>Rec: {selectedApplicant.recommendationStatus}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs mt-3">
                        <div className="bg-[#0B1F3A] text-white p-2.5 rounded-xl border border-slate-800 shadow-2xs">
                          <span className="text-slate-300 text-[9.5px] block font-extrabold uppercase tracking-wider">Requested Loan</span>
                          <strong className="text-sm sm:text-base font-black text-[#F3D375] tabular-nums mt-0.5 block leading-tight font-body">
                            ₹{(selectedApplicant.loanAmount || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="bg-blue-50/70 p-2.5 rounded-xl border border-blue-200/80 shadow-2xs">
                          <span className="text-blue-700 text-[9.5px] block font-extrabold uppercase tracking-wider">Proposed EMI</span>
                          <strong className="text-sm sm:text-base font-black text-[#0B1F3A] tabular-nums mt-0.5 block leading-tight font-body">
                            ₹{(selectedApplicant.proposedEmi || 0).toLocaleString('en-IN')} <span className="text-[10px] font-bold text-slate-500">/ week</span>
                          </strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Loan Plan</span>
                          <strong className="text-slate-900 font-bold text-xs mt-0.5 block leading-snug break-words" title={selectedApplicant.loanProduct}>
                            {selectedApplicant.loanProduct}
                          </strong>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Tenor</span>
                          <strong className="text-slate-900 font-bold text-xs mt-0.5 block tabular-nums">{selectedApplicant.tenorWeeks} Weeks</strong>
                        </div>
                        <div className="col-span-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
                          <span className="text-slate-500 text-[10px] block font-extrabold uppercase tracking-wider">Loan Purpose</span>
                          <p className="text-slate-800 font-semibold text-xs leading-snug mt-0.5 truncate">{selectedApplicant.loanPurpose}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Direct In-Drawer Action Card (Executive Command Center) */}
                {(() => {
                  const isAllCreditAuditDone =
                    selectedApplicant.customerVerificationStatus === 'Verified' &&
                    selectedApplicant.kycStatus === 'Verified' &&
                    selectedApplicant.documentStatus === 'Verified' &&
                    selectedApplicant.recommendationStatus === 'Approved';

                  if (isAllCreditAuditDone && activeActionStage === 'view') {
                    return (
                      <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50 border border-emerald-300 text-slate-900 shadow-2xs flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <CheckCircle2 size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-black text-emerald-950 text-xs uppercase tracking-wide">
                                Credit Manager Sanctions & Approvals Completed
                              </h4>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[9px] font-black uppercase tracking-wider shadow-2xs">
                                BM Review Queued
                              </span>
                            </div>
                            <p className="text-emerald-900 font-medium text-[11px] mt-0.5 leading-snug">
                              Customer profile, KYC records, documents, and loan recommendation validated. File queued for <strong className="font-black">Branch Manager</strong> sanction.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-emerald-300 text-emerald-900 font-extrabold text-xs shadow-2xs">
                            <Check size={12} className="text-emerald-700 stroke-[2.5]" />
                            Sanction Ready
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-blue-50/70 via-white to-slate-50 border border-blue-200/90 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                        <h4 className="font-extrabold text-xs text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-blue-600 shadow-[0_0_8px_rgba(37,99,235,0.7)] animate-pulse shrink-0" />
                          <span>Credit Manager Action:</span>
                          <span className="text-blue-700 font-black">
                            {activeActionStage === 'customer_verify'
                              ? '1. Customer Verification'
                              : activeActionStage === 'kyc_verify'
                              ? '2. KYC Verification'
                              : activeActionStage === 'loan_recommend'
                              ? '4. Loan Recommendation'
                              : activeActionStage === 'customer_approve'
                              ? '5. Customer Approval'
                              : 'Operational Audit & Actions'}
                          </span>
                        </h4>
                      </div>

                      {/* Stage 1 Form: Customer Verification */}
                      {activeActionStage === 'customer_verify' && (
                        <div className="space-y-2.5 text-xs">
                          <div>
                            <label className="font-extrabold text-slate-700 text-xs block mb-1">Customer Verification Remarks</label>
                            <input
                              type="text"
                              placeholder="e.g. Physical residence and business verified. In good community standing."
                              value={actionRemarks}
                              onChange={(e) => setActionRemarks(e.target.value)}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-xs font-semibold text-slate-900 placeholder:text-slate-400 shadow-2xs"
                            />
                          </div>
                          <div className="flex items-center gap-2.5 pt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleCustomerVerify('Verified')}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 transition-all text-xs"
                            >
                              <Check size={13} className="stroke-[2.5]" />
                              <span>Confirm Customer Verification</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCustomerVerify('Rejected')}
                              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-extrabold cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all shadow-2xs text-xs"
                            >
                              <X size={13} className="stroke-[2.5]" />
                              <span>Reject Customer</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveActionStage('view')}
                              className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer active:scale-95 transition-all text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Stage 2 Form: KYC Verification */}
                      {activeActionStage === 'kyc_verify' && (
                        <div className="space-y-2.5 text-xs">
                          <div>
                            <label className="font-extrabold text-slate-700 text-xs block mb-1">Digital KYC Verification Remarks</label>
                            <input
                              type="text"
                              placeholder="e.g. Aadhaar & PAN details validated with repository."
                              value={actionRemarks}
                              onChange={(e) => setActionRemarks(e.target.value)}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-xs font-semibold text-slate-900 placeholder:text-slate-400 shadow-2xs"
                            />
                          </div>
                          <div className="flex items-center gap-2.5 pt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleKycVerify('Verified')}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 transition-all text-xs"
                            >
                              <Check size={13} className="stroke-[2.5]" />
                              <span>Confirm KYC Verification</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleKycVerify('Rejected')}
                              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-extrabold cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all shadow-2xs text-xs"
                            >
                              <X size={13} className="stroke-[2.5]" />
                              <span>Reject KYC</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveActionStage('view')}
                              className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer active:scale-95 transition-all text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Stage 4 Form: Loan Recommendation */}
                      {activeActionStage === 'loan_recommend' && (
                        <div className="space-y-2.5 text-xs">
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="font-extrabold text-slate-700 text-xs block mb-1">Recommended Amount (₹)</label>
                              <input
                                type="number"
                                value={recAmount}
                                onChange={(e) => setRecAmount(parseEditableNumber(e.target.value))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 tabular-nums text-xs font-bold text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="font-extrabold text-slate-700 text-xs block mb-1">Recommended Tenor (Weeks)</label>
                              <input
                                type="number"
                                value={recTenor}
                                onChange={(e) => setRecTenor(parseEditableNumber(e.target.value))}
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 tabular-nums text-xs font-bold text-slate-900"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="font-extrabold text-slate-700 text-xs block mb-1">Recommendation Notes</label>
                            <input
                              type="text"
                              placeholder="e.g. Recommended for ₹35,000 based on verified repayment capacity and group guarantee."
                              value={actionRemarks}
                              onChange={(e) => setActionRemarks(e.target.value)}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-xs font-semibold text-slate-900 placeholder:text-slate-400 shadow-2xs"
                            />
                          </div>
                          <div className="flex items-center gap-2.5 pt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleLoanRecommend('Approved')}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 transition-all text-xs"
                            >
                              <Check size={13} className="stroke-[2.5]" />
                              <span>Submit Loan Recommendation</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoanRecommend('Rejected')}
                              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-extrabold cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all shadow-2xs text-xs"
                            >
                              <X size={13} className="stroke-[2.5]" />
                              <span>Decline Recommendation</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveActionStage('view')}
                              className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer active:scale-95 transition-all text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Stage 5 Form: Customer Approval */}
                      {activeActionStage === 'customer_approve' && (
                        <div className="space-y-2.5 text-xs">
                          <div>
                            <label className="font-extrabold text-slate-700 text-xs block mb-1">Credit Manager Approval Remarks</label>
                            <input
                              type="text"
                              placeholder="e.g. All 4 verification stages completed and validated. Approved for Branch Manager sanction."
                              value={actionRemarks}
                              onChange={(e) => setActionRemarks(e.target.value)}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-xs font-semibold text-slate-900 placeholder:text-slate-400 shadow-2xs"
                            />
                          </div>
                          <div className="flex items-center gap-2.5 pt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleCustomerApproval('Approved')}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 transition-all text-xs"
                            >
                              <Check size={13} className="stroke-[2.5]" />
                              <span>Approve Customer → Send to Branch Manager</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCustomerApproval('Rejected')}
                              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-extrabold cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all shadow-2xs text-xs"
                            >
                              <X size={13} className="stroke-[2.5]" />
                              <span>Reject Customer</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveActionStage('view')}
                              className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer active:scale-95 transition-all text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Default View Mode: Available Quick Actions */}
                      {activeActionStage === 'view' && (
                        <div>
                          <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
                            <p className="text-slate-700 font-bold text-[11px]">
                              Choose a verification or decision action to execute for this applicant:
                            </p>
                            <div className="flex items-center gap-2 flex-wrap">
                              {selectedApplicant.customerVerificationStatus === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveActionStage('customer_verify')}
                                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-xs transition-colors text-xs active:scale-95"
                                >
                                  Verify Customer
                                </button>
                              )}
                              {selectedApplicant.kycStatus === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveActionStage('kyc_verify')}
                                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-xs transition-colors text-xs active:scale-95"
                                >
                                  Verify KYC
                                </button>
                              )}
                              {(selectedApplicant.documentStatus === 'Pending' || selectedApplicant.documentStatus === 'Incomplete') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const appDocs = selectedApplicant.documents && selectedApplicant.documents.length === 4
                                      ? selectedApplicant.documents
                                      : createPdfCompliantDocuments(selectedApplicant, selectedApplicant.documents || []);
                                    appDocs.forEach((d) => {
                                      if (d.status !== 'verified') {
                                        creditManagerService.updateDocumentStatus(selectedApplicant.id, d.id, 'verified');
                                      }
                                    });
                                    addToast({
                                      type: 'success',
                                      title: 'All Documents Verified',
                                      message: `All uploaded documents for ${selectedApplicant.customerName} marked as verified.`,
                                    });
                                    loadData(true);
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-xs transition-colors text-xs active:scale-95"
                                >
                                  Verify All Documents
                                </button>
                              )}
                              {selectedApplicant.recommendationStatus === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveActionStage('loan_recommend')}
                                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-xs transition-colors text-xs active:scale-95"
                                >
                                  Review Recommendation
                                </button>
                              )}
                              {selectedApplicant.finalApprovalStatus === 'Pending' && selectedApplicant.recommendationStatus === 'Approved' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveActionStage('customer_approve')}
                                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer shadow-xs transition-colors text-xs active:scale-95"
                                >
                                  Approve Customer
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Drawer Footer */}
              <div className="bg-white px-5 py-3 sm:px-6 sm:py-3.5 border-t border-slate-200/90 flex items-center justify-between flex-shrink-0">
                <div className="flex items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold">
                    <Building size={12} className="text-blue-600 shrink-0" />
                    <span>Branch: <strong className="text-[#0B1F3A] font-extrabold">{selectedApplicant.branchId}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold">
                    <Calendar size={12} className="text-slate-500 shrink-0" />
                    <span>Applied: <strong className="text-slate-900 font-mono font-extrabold">{selectedApplicant.appliedDate}</strong></span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApplicant(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 text-xs font-black transition-all cursor-pointer shadow-2xs active:scale-95 border border-slate-300"
                >
                  Close File
                </button>
              </div>
            </motion.div>
          </div>,
          document.body
        )}
      </AnimatePresence>

      {/* DOCUMENT LIGHTBOX MODAL */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {previewDocument && (
            <motion.div
              key="credit-dashboard-lightbox-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setPreviewDocument(null);
                }
              }}
              className="fixed inset-0 top-0 left-0 right-0 bottom-0 z-[99999] flex flex-col items-center justify-between p-3 sm:p-5 bg-slate-950/95 backdrop-blur-md cursor-pointer select-none"
            >
            {/* Top Toolbar / Header */}
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full max-w-4xl bg-[#0B1F3A]/95 backdrop-blur-md px-4 sm:px-6 py-3 rounded-2xl border border-white/10 flex items-center justify-between gap-3 text-white shadow-2xl cursor-default shrink-0"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-2 h-6 bg-[#D4AF37] rounded-full shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black uppercase tracking-wider truncate">
                      {previewDocument.docName || previewDocument.title}
                    </span>
                    {previewDocument.customerName && (
                      <span className="text-[11px] text-slate-300 font-medium truncate hidden sm:inline">
                        • {previewDocument.customerName}
                      </span>
                    )}
                    {previewDocument.status && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                        previewDocument.status === 'verified'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}>
                        {previewDocument.status}
                      </span>
                    )}
                  </div>
                  {previewDocument.fileName && (
                    <p className="text-[10.5px] text-slate-400 font-mono truncate mt-0.5">
                      {previewDocument.fileName}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 sm:p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewZoom(1)}
                  className="px-2 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white font-mono text-[11px] font-bold transition-colors cursor-pointer"
                  title="Reset Zoom"
                >
                  {Math.round(previewZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 sm:p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewRotation((r) => (r + 90) % 360)}
                  className="p-1.5 sm:p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Rotate 90°"
                >
                  <RotateCw size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => window.open(previewDocument.url, '_blank')}
                  className="p-1.5 sm:p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer hidden sm:flex"
                  title="Open Image in New Tab"
                >
                  <ExternalLink size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDocument(null)}
                  className="p-1.5 sm:p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 hover:text-white border border-rose-500/30 transition-colors shrink-0 cursor-pointer"
                  title="Close (Esc)"
                >
                  <X size={18} />
                </button>
              </div>
            </motion.div>

            {/* Central Dedicated Image Viewer */}
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setPreviewDocument(null);
                }
              }}
              className="flex-1 w-full max-w-5xl flex items-center justify-center p-2 sm:p-4 overflow-hidden"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                className="relative max-w-full max-h-[78vh] flex items-center justify-center cursor-default"
              >
                <img
                  src={previewDocument.url}
                  alt={previewDocument.title}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%230B1F3A"/><rect x="20" y="20" width="560" height="360" rx="12" fill="%23132B4F" stroke="%23D4AF37" stroke-width="2"/><text x="300" y="180" font-family="sans-serif" font-size="20" font-weight="bold" fill="%23D4AF37" text-anchor="middle">${encodeURIComponent(previewDocument.docName || previewDocument.title)}</text><text x="300" y="220" font-family="sans-serif" font-size="14" fill="%2394A3B8" text-anchor="middle">Golden Leaf Finance • Document Verification</text></svg>`;
                  }}
                  onDoubleClick={() => setPreviewZoom((z) => (z > 1 ? 1 : 1.75))}
                  style={{
                    transform: `scale(${previewZoom}) rotate(${previewRotation}deg)`,
                    transition: 'transform 0.2s cubic-bezier(0.2, 0, 0, 1)',
                  }}
                  className="max-w-full max-h-[74vh] object-contain rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.7)] select-none border border-white/10"
                />
              </motion.div>
            </div>

            {/* Bottom Floating Info / Keyboard Hints */}
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="w-full max-w-4xl bg-[#0B1F3A]/85 backdrop-blur-md px-4 sm:px-6 py-2.5 rounded-2xl border border-white/10 flex items-center justify-between text-xs text-slate-300 shadow-xl cursor-default shrink-0"
            >
              <span className="text-[11px] font-medium text-slate-400">
                Golden Leaf Finance • Confidential Identity Document
              </span>
              <div className="flex items-center gap-3 text-[11px] text-slate-300">
                <span className="hidden sm:inline text-slate-400">
                  Tip: Double-click to zoom • Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[10px] text-white">ESC</kbd> or click backdrop to close
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewDocument(null)}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}
    </div>
  );
};

export default CreditDashboard;
