// ──────────────────────────────────────────────────
// Golden Leaf Finance — Unified Customer-Centric Loan Verification & Approval
// Single-Screen 5-Stage Processing Workflow + Inline Expandable Accordion + Audit Timeline
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, ShieldCheck, CheckCircle2,
  X, AlertCircle, Download,
  Search, RotateCcw, ArrowLeft, ShieldAlert,
  ZoomIn, ZoomOut, RotateCw, ExternalLink, Maximize2, Minimize2, Edit2, Save
} from 'lucide-react';
import {
  creditManagerService,
  type CreditApplicant,
  type VerificationDocument,
  type WorkflowStageKey,
  getCreditManagerRejectionDetails,
  isCreditManagerRejected,
  matchBranchId,
  resolveApplicantWorkflowStage,
} from '../../services/creditManagerService';
import { businessLoanService } from '../../services/businessLoanService';
import { refreshMonitoringDataFromCloud } from '../../services/monitoringDataService';
import { getStoredBranches } from '../../services/branchService';
import { useUIStore, useAuthStore } from '../../store';
import { isCreditManagerOnlyRole } from '../../types/auth.types';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { BranchCollectionGroupsPanel } from '../collection/components/BranchCollectionGroupsPanel';
import { UnifiedCustomerWorkflowCard } from './components/UnifiedCustomerWorkflowCard';
import { ReturnForCorrectionModal } from './components/ReturnForCorrectionModal';
import {
  getAadhaarDocUrl,
  getPanDocUrl,
  getVoterDocUrl
} from '../../utils/kycDocumentGenerator';
import { parseEditableNumber } from '../../utils/numericInput';

type VerificationTab = 'customer' | 'kyc' | 'docs' | 'recommend' | 'approval' | 'rejected';
type UnifiedStageFilter =
  | 'all'
  | 'pending'
  | 'customer'
  | 'kyc'
  | 'docs'
  | 'recommend'
  | 'approval'
  | 'approved'
  | 'returned'
  | 'rejected';

export const CreditVerificationPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { addToast, selectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const activeBranchId =
    selectedBranchId ||
    currentUser?.customClaims?.branchId ||
    currentUser?.customClaims?.homeBranchId ||
    'all';

  const resolveBranchLabel = (branchId?: string): string => {
    if (!branchId) return currentUser?.customClaims?.branchName || 'Assigned Branch';
    const clean = branchId.trim().toLowerCase();
    const matched =
      getStoredBranches().find(
        (b) =>
          b.id.trim().toLowerCase() === clean ||
          (b.code || '').trim().toLowerCase() === clean ||
          b.name.trim().toLowerCase() === clean
      ) ||
      getStoredBranches().find(
        (b) =>
          matchBranchId(b.id, branchId) ||
          (b.code && matchBranchId(b.code, branchId)) ||
          matchBranchId(b.name, branchId)
      );
    if (matched) return `${matched.name}${matched.code ? ` (${matched.code})` : ''}`;
    return branchId;
  };

  const getInitialStageFromPath = (pathname: string): UnifiedStageFilter => {
    if (pathname.includes('/verification/kyc')) return 'kyc';
    if (pathname.includes('/verification/docs')) return 'docs';
    if (pathname.includes('/verification/recommend')) return 'recommend';
    if (pathname.includes('/verification/approval')) return 'approval';
    return 'pending';
  };

  const [activeTab, setActiveTab] = useState<VerificationTab>('customer');
  const [stageFilter, setStageFilter] = useState<UnifiedStageFilter>(() =>
    getInitialStageFromPath(location.pathname)
  );
  const [workspaceSection, setWorkspaceSection] = useState<'verification' | 'groups'>(() =>
    new URLSearchParams(location.search).get('tab') === 'groups' ? 'groups' : 'verification'
  );
  const [applicants, setApplicants] = useState<CreditApplicant[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loanTypeFilter, setLoanTypeFilter] = useState<string>('all');
  const [branchFilterLocal, setBranchFilterLocal] = useState<string>('all');
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [returnModalState, setReturnModalState] = useState<{
    isOpen: boolean;
    app: CreditApplicant;
    stage: WorkflowStageKey;
    initialNotes: string;
  } | null>(null);

  // Floating Document Lightbox Preview
  const [previewDocument, setPreviewDocument] = useState<{
    title: string;
    url: string;
    fileName?: string;
    docName?: string;
    customerName?: string;
    status?: string;
    docCategory?: 'aadhaar' | 'pan' | 'voter' | 'other';
    currentSide?: 'front' | 'back';
    applicant?: CreditApplicant;
  } | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [previewRotation, setPreviewRotation] = useState<number>(0);
  const [isTabMinimized, setIsTabMinimized] = useState<boolean>(false);
  const [isTabMaximized, setIsTabMaximized] = useState<boolean>(false);

  // Document Rejection Modal
  const [docRejectModal, setDocRejectModal] = useState<{
    isOpen: boolean;
    applicantId: string;
    docId: string;
    docName: string;
    customerName: string;
    isCurrentlyRejected?: boolean;
  } | null>(null);
  const [docRejectReason, setDocRejectReason] = useState('');

  // Edit / Correct Applicant Profile Modal
  const [editModalApplicant, setEditModalApplicant] = useState<CreditApplicant | null>(null);
  const [editFormData, setEditFormData] = useState<Partial<CreditApplicant>>({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const handleOpenEditModal = (applicant: CreditApplicant) => {
    setEditModalApplicant(applicant);
    setEditFormData({
      customerName: applicant.customerName || '',
      fatherOrSpouseName: applicant.fatherOrSpouseName || '',
      phone: applicant.phone || '',
      alternatePhone: applicant.alternatePhone || '',
      address: applicant.address || '',
      city: applicant.city || '',
      centerName: applicant.centerName || '',
      groupName: applicant.groupName || '',
      occupation: applicant.occupation || '',
      monthlyIncome: applicant.monthlyIncome || undefined,
      monthlyExpenses: applicant.monthlyExpenses || undefined,
      loanAmount: applicant.loanAmount || undefined,
      tenorWeeks: applicant.tenorWeeks || undefined,
      proposedEmi: applicant.proposedEmi || undefined,
      loanPurpose: applicant.loanPurpose || '',
    });
  };

  const handleSaveEditModal = () => {
    if (!editModalApplicant) return;
    setIsSavingEdit(true);
    try {
      creditManagerService.updateApplicant(editModalApplicant.id, editFormData);
      addToast({
        type: 'success',
        title: 'Applicant Details Updated ✓',
        message: `Successfully saved corrections for ${editFormData.customerName || editModalApplicant.customerName}.`,
      });
      setEditModalApplicant(null);
      refreshList();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Save Failed',
        message: err.message || 'Could not update applicant details.',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const userRole = currentUser?.customClaims?.role ?? (currentUser as any)?.role;
  const isCreditManagerOnly = isCreditManagerOnlyRole(userRole);
  const isCreditManager = !userRole || userRole === 'credit_manager' || userRole === 'admin' || userRole === 'branch_manager';
  const effectiveWorkspaceSection: 'verification' | 'groups' = isCreditManagerOnly
    ? 'verification'
    : workspaceSection;

  useEffect(() => {
    if (isCreditManagerOnly && workspaceSection !== 'verification') {
      setWorkspaceSection('verification');
    }
  }, [isCreditManagerOnly, workspaceSection]);

  const refreshList = () => {
    try {
      setIsLoading(true);
      setHasError(false);
      const list = creditManagerService.getApplicants();
      setApplicants([...list]);
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshList();
    void creditManagerService.syncFromSupabase();
    void refreshMonitoringDataFromCloud(false);

    const unsubscribe = creditManagerService.subscribe(() => {
      refreshList();
    });
    const handleUpdated = () => {
      refreshList();
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes('glf_credit_manager') || e.key.includes('business_loan') || e.key.includes('collection_groups')) {
        creditManagerService.reloadFromStorage();
      }
    };
    const handleFocus = () => {
      creditManagerService.reloadFromStorage();
      void creditManagerService.syncFromSupabase();
      void refreshMonitoringDataFromCloud(false);
    };

    window.addEventListener('glf_credit_manager_updated', handleUpdated);
    window.addEventListener('glf-business-loan-updated', handleUpdated);
    window.addEventListener('glf-customers-updated', handleUpdated);
    window.addEventListener('glf-collection-groups-updated', handleUpdated);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);
    return () => {
      unsubscribe();
      window.removeEventListener('glf_credit_manager_updated', handleUpdated);
      window.removeEventListener('glf-business-loan-updated', handleUpdated);
      window.removeEventListener('glf-customers-updated', handleUpdated);
      window.removeEventListener('glf-collection-groups-updated', handleUpdated);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const search = params.get('search');
    if (search) {
      setSearchQuery(search);
    }
    const routeStage = getInitialStageFromPath(location.pathname);
    if (routeStage !== 'all') {
      setStageFilter(routeStage);
      setActiveTab(routeStage === 'kyc' ? 'kyc' : routeStage === 'docs' ? 'docs' : routeStage === 'recommend' ? 'recommend' : 'approval');
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewDocument) {
        setPreviewDocument(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDocument]);

  // View KYC Identity Document in floating lightbox
  const handleViewKycDocument = (
    app: CreditApplicant,
    docType: 'aadhaar' | 'pan' | 'voter' | 'other',
    side: 'front' | 'back' = 'front'
  ) => {
    setPreviewZoom(1);
    setPreviewRotation(0);
    setIsTabMinimized(false);
    if (docType === 'aadhaar') {
      const url = getAadhaarDocUrl(app, side);
      setPreviewDocument({
        title: `Aadhaar Card (${side === 'front' ? 'Front Side' : 'Back Side'}) — ${app.customerName}`,
        url,
        docName: `Aadhaar Card (${side === 'front' ? 'Front Side' : 'Back Side'})`,
        fileName: `${app.customerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_aadhaar_${side}.svg`,
        customerName: app.customerName,
        status: app.kycStatus,
        docCategory: 'aadhaar',
        currentSide: side,
        applicant: app,
      });
    } else if (docType === 'pan') {
      const url = getPanDocUrl(app);
      setPreviewDocument({
        title: `PAN Card — ${app.customerName}`,
        url,
        docName: 'PAN Card (Permanent Account Number)',
        fileName: `${app.customerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_pan_card.svg`,
        customerName: app.customerName,
        status: app.kycStatus,
        docCategory: 'pan',
        applicant: app,
      });
    } else if (docType === 'voter') {
      const url = getVoterDocUrl(app);
      setPreviewDocument({
        title: `Voter ID (EPIC) — ${app.customerName}`,
        url,
        docName: 'Voter ID (Elector Photo Identity Card)',
        fileName: `${app.customerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_voter_id.svg`,
        customerName: app.customerName,
        status: app.kycStatus,
        docCategory: 'voter',
        applicant: app,
      });
    }
  };

  // Toggle individual document verification status
  const handleToggleDocItem = (
    applicantId: string,
    docId: string,
    status: 'verified' | 'rejected' | 'pending',
    remarks?: string
  ) => {
    if (isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      creditManagerService.updateDocumentStatus(
        applicantId,
        docId,
        status,
        remarks,
        currentUser?.displayName || 'Credit Manager'
      );
      addToast({
        type: status === 'verified' ? 'success' : 'warning',
        title: 'Document Status Updated',
        message: `Document marked as ${status.toUpperCase()}.${remarks ? ` (${remarks})` : ''}`,
      });
      if (status === 'rejected' && expandedCustomerId === applicantId) {
        setExpandedCustomerId(null);
      }
      refreshList();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Document Locked',
        message: err?.message || 'Document cannot be modified after approval.',
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Document downloader
  const downloadDocumentFile = async (
    doc: { fileName: string; fileUrl?: string; name: string },
    customerName: string
  ) => {
    try {
      const fileName =
        doc.fileName.endsWith('.jpg') || doc.fileName.endsWith('.png') || doc.fileName.endsWith('.jpeg') || doc.fileName.endsWith('.pdf')
          ? doc.fileName
          : `${doc.fileName}.jpg`;
      const targetUrl = doc.fileUrl || '';

      if (targetUrl.startsWith('data:') || targetUrl.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = targetUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      if (targetUrl.startsWith('http')) {
        const res = await fetch(targetUrl, { mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          const blobUrl = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
          return;
        }
      }

      addToast({ type: 'info', title: 'Document Artifact', message: `Prepared ${doc.name} for ${customerName}.` });
    } catch {
      addToast({ type: 'error', title: 'Download Failed', message: `Could not download ${doc.fileName}.` });
    }
  };

  // ── UNIFIED INLINE STAGE HANDLERS ──
  const requireManagerRole = () => {
    if (!isCreditManager) {
      addToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only authorized Credit Managers can perform verification and approval actions.',
      });
      return false;
    }
    return true;
  };

  const handleStageCustomerAction = (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => {
    if (!requireManagerRole() || isProcessingAction) return;
    if (status === 'Rejected' && !remarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for customer rejection.' });
      return;
    }
    setIsProcessingAction(true);
    try {
      const managerName = currentUser?.displayName || 'Credit Manager';
      const finalRemarks = remarks.trim() || (status === 'Verified' ? 'Customer profile verified by Credit Manager.' : 'Profile verification rejected.');
      creditManagerService.updateCustomerVerification(app.id, status, finalRemarks, managerName);

      if (app.customerId?.startsWith('GLF-BL-')) {
        try {
          if (status === 'Verified') businessLoanService.verifyByCreditManager(app.customerId, managerName, finalRemarks);
          else businessLoanService.returnToCro(app.customerId, finalRemarks, managerName);
        } catch (e) {
          console.warn('Business loan sync note:', e);
        }
      }

      addToast({
        type: status === 'Verified' ? 'success' : 'error',
        title: `Customer ${status}`,
        message:
          status === 'Rejected'
            ? `${app.customerName} rejected and moved to Rejection List.`
            : `${app.customerName}'s Customer Verification completed.`,
      });
      if (status === 'Rejected' && expandedCustomerId === app.id) setExpandedCustomerId(null);
      refreshList();
    } catch (err: any) {
      addToast({ type: 'warning', title: 'Action Blocked', message: err?.message || 'Stage already completed or locked.' });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleStageKycAction = (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => {
    if (!requireManagerRole() || isProcessingAction) return;
    if (status === 'Verified' && (!app.phone || !app.address || !app.aadhaarNumber)) {
      addToast({ type: 'error', title: 'Validation Failed', message: 'Mobile, address, and Aadhaar number are required for KYC verification.' });
      return;
    }
    if (status === 'Rejected' && !remarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please enter reason for KYC rejection.' });
      return;
    }
    setIsProcessingAction(true);
    try {
      const managerName = currentUser?.displayName || 'Credit Manager';
      const finalRemarks = remarks.trim() || (status === 'Verified' ? 'KYC documents validated.' : 'KYC rejected.');
      creditManagerService.updateKycVerification(app.id, status, finalRemarks, managerName);

      if (app.customerId?.startsWith('GLF-BL-')) {
        try {
          if (status === 'Verified') businessLoanService.verifyByCreditManager(app.customerId, managerName, finalRemarks);
          else businessLoanService.returnToCro(app.customerId, finalRemarks, managerName);
        } catch (e) {
          console.warn('Business loan sync note:', e);
        }
      }

      addToast({
        type: status === 'Verified' ? 'success' : 'error',
        title: `KYC ${status}`,
        message: status === 'Rejected' ? `${app.customerName} rejected and moved to Rejection List.` : `KYC verified for ${app.customerName}.`,
      });
      if (status === 'Rejected' && expandedCustomerId === app.id) setExpandedCustomerId(null);
      refreshList();
    } catch (err: any) {
      addToast({ type: 'warning', title: 'Action Blocked', message: err?.message || 'KYC stage already completed or locked.' });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleStageDocsAction = (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => {
    if (!requireManagerRole() || isProcessingAction) return;
    if (status === 'Rejected' && !remarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide rejection reason for documents.' });
      return;
    }
    setIsProcessingAction(true);
    try {
      const managerName = currentUser?.displayName || 'Credit Manager';
      const finalRemarks = remarks.trim() || (status === 'Verified' ? 'All required documents verified.' : 'Document discrepancy rejected.');
      creditManagerService.verifyAllStageDocuments(app.id, status, finalRemarks, managerName);

      addToast({
        type: status === 'Verified' ? 'success' : 'error',
        title: `Documents ${status}`,
        message: status === 'Rejected' ? `${app.customerName} rejected and moved to Rejection List.` : `Document Verification approved for ${app.customerName}.`,
      });
      if (status === 'Rejected' && expandedCustomerId === app.id) setExpandedCustomerId(null);
      refreshList();
    } catch (err: any) {
      addToast({ type: 'warning', title: 'Action Blocked', message: err?.message || 'Document stage already completed or locked.' });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleStageRecommendAction = (
    app: CreditApplicant,
    status: 'Approved' | 'Rejected',
    notes: string,
    amount: number,
    tenor: number,
    manualProposedEmi?: number
  ) => {
    if (!requireManagerRole() || isProcessingAction) return;
    if (status === 'Rejected' && !notes.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for rejecting loan recommendation.' });
      return;
    }
    setIsProcessingAction(true);
    try {
      const managerName = currentUser?.displayName || 'Credit Manager';
      const finalNotes =
        notes.trim() ||
        (status === 'Approved'
          ? `Recommended ₹${amount.toLocaleString('en-IN')} / ${tenor} cycles by ${managerName}.`
          : 'Loan recommendation rejected.');
      creditManagerService.updateLoanRecommendation(
        app.id,
        status,
        finalNotes,
        amount,
        tenor,
        managerName,
        manualProposedEmi
      );

      addToast({
        type: status === 'Approved' ? 'success' : 'error',
        title: status === 'Approved' ? 'Loan Recommended ✓' : 'Loan Appraisal Rejected',
        message:
          status === 'Rejected'
            ? `${app.customerName} rejected and moved to Rejection List.`
            : `Loan Recommendation saved for ${app.customerName}.`,
      });
      if (status === 'Rejected' && expandedCustomerId === app.id) setExpandedCustomerId(null);
      refreshList();
    } catch (err: any) {
      addToast({ type: 'warning', title: 'Action Blocked', message: err?.message || 'Recommendation stage already completed or locked.' });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleStageFinalApprovalAction = (
    app: CreditApplicant,
    status: 'Approved' | 'Rejected',
    remarks: string,
    approvedAmount: number
  ) => {
    if (!requireManagerRole() || isProcessingAction) return;
    if (status === 'Rejected' && !remarks.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for application rejection.' });
      return;
    }
    setIsProcessingAction(true);
    const managerName = currentUser?.displayName || 'Credit Manager';
    const finalRemarks =
      remarks.trim() ||
      (status === 'Approved'
        ? 'All stages verified and approved by Credit Manager. Forwarded to Branch Manager.'
        : 'Application rejected at Final Approval.');
    try {
      creditManagerService.finalizeCustomerApproval(app.id, status, finalRemarks, managerName, approvedAmount);
      if (app.customerId?.startsWith('GLF-BL-')) {
        try {
          if (status === 'Approved') businessLoanService.verifyByCreditManager(app.customerId, managerName, finalRemarks);
          else businessLoanService.returnToCro(app.customerId, finalRemarks, managerName);
        } catch (e) {
          console.warn('Business loan sync note:', e);
        }
      }
      addToast({
        type: status === 'Approved' ? 'success' : 'error',
        title: status === 'Approved' ? 'Pending BM Verification ✓' : 'Application Rejected',
        message:
          status === 'Approved'
            ? `${app.customerName} moved to Approved tab and sent to Branch Manager Pending Verification.`
            : `${app.customerName} rejected and moved to Rejection List.`,
      });
      if (expandedCustomerId === app.id) setExpandedCustomerId(null);
      refreshList();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Approval Blocked',
        message: err?.message || 'Complete preceding verification stages before final approval.',
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleRequestCorrection = (app: CreditApplicant, stage: WorkflowStageKey, remarks: string) => {
    if (!requireManagerRole() || isProcessingAction) return;
    setReturnModalState({
      isOpen: true,
      app,
      stage,
      initialNotes: remarks || '',
    });
  };

  const handleConfirmReturnToCro = (notes: string) => {
    if (!returnModalState || isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      const { app, stage } = returnModalState;
      const managerName = currentUser?.displayName || 'Credit Manager';
      creditManagerService.returnApplicationForCorrection({
        id: app.id,
        fromRole: 'credit_manager',
        toRole: 'field_officer',
        stage,
        targetStages: [stage],
        notes,
        actorName: managerName,
      });
      if (app.customerId?.startsWith('GLF-BL-')) {
        try {
          businessLoanService.returnToCro(app.customerId, notes, managerName);
        } catch (e) {
          console.warn('Business loan return sync note:', e);
        }
      }
      addToast({
        type: 'info',
        title: 'Returned for Correction',
        message: `${app.customerName} returned to Field Officer (${app.registeredBy || 'CRO'}) with mandatory notes.`,
      });
      if (expandedCustomerId === app.id) setExpandedCustomerId(null);
      setReturnModalState(null);
      refreshList();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Return Failed',
        message: err?.message || 'Unable to return application for correction.',
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // ── BRANCH SCOPING & REJECTION ISOLATION ──
  const branchScopedApplicants = applicants.filter((app) => {
    if (activeBranchId && activeBranchId !== 'all' && !matchBranchId(activeBranchId, app.branchId)) {
      return false;
    }
    if (branchFilterLocal !== 'all' && !matchBranchId(branchFilterLocal, app.branchId)) {
      return false;
    }
    if (loanTypeFilter !== 'all' && (app.loanProduct || 'Group Loan') !== loanTypeFilter) {
      return false;
    }
    return true;
  });

  const activeApplicants = branchScopedApplicants.filter((app) => !isCreditManagerRejected(app));
  const rejectedApplicants = branchScopedApplicants.filter((app) => isCreditManagerRejected(app));

  const distinctBranches = Array.from(
    new Map(
      applicants
        .filter((a) => a.branchId)
        .map((a) => [a.branchId, resolveBranchLabel(a.branchId)])
    ).entries()
  );
  const distinctLoanTypes = Array.from(
    new Set(applicants.map((a) => a.loanProduct || 'Group Loan').filter(Boolean))
  );

  const pendingCmApps = activeApplicants.filter(
    (a) => resolveApplicantWorkflowStage(a) === 'PENDING_CM_VERIFICATION'
  );
  const approvedCmApps = activeApplicants.filter((a) => {
    const st = resolveApplicantWorkflowStage(a);
    return (
      st === 'PENDING_BM_VERIFICATION' ||
      st === 'PENDING_ADMIN_APPROVAL' ||
      st === 'READY_FOR_DISBURSEMENT' ||
      st === 'DISBURSED'
    );
  });
  const returnedToCroApps = activeApplicants.filter(
    (a) =>
      resolveApplicantWorkflowStage(a) === 'RETURNED_FOR_CORRECTION' &&
      a.returnedToRole === 'field_officer'
  );

  // Live filter counts
  const stageCounts = {
    all: activeApplicants.length,
    pending: pendingCmApps.length,
    customer: pendingCmApps.filter((a) => a.customerVerificationStatus === 'Pending').length,
    kyc: pendingCmApps.filter((a) => a.kycStatus === 'Pending').length,
    docs: pendingCmApps.filter((a) => a.documentStatus === 'Pending' || a.documentStatus === 'Incomplete').length,
    recommend: pendingCmApps.filter((a) => a.recommendationStatus === 'Pending').length,
    approval: pendingCmApps.filter(
      (a) =>
        a.finalApprovalStatus === 'Pending' &&
        a.customerVerificationStatus === 'Verified' &&
        a.kycStatus === 'Verified' &&
        a.documentStatus === 'Verified' &&
        a.recommendationStatus === 'Approved'
    ).length,
    approved: approvedCmApps.length,
    returned: returnedToCroApps.length,
    rejected: rejectedApplicants.length,
  };

  const isViewingRejectionList = activeTab === 'rejected' || stageFilter === 'rejected';
  const baseScopedList = isViewingRejectionList ? rejectedApplicants : activeApplicants;

  const filteredApplicants = baseScopedList.filter((app) => {
    const q = searchQuery.toLowerCase().trim();
    const rej = isViewingRejectionList ? getCreditManagerRejectionDetails(app) : null;
    const matchesSearch =
      !q ||
      app.customerName.toLowerCase().includes(q) ||
      app.customerId.toLowerCase().includes(q) ||
      app.id.toLowerCase().includes(q) ||
      (app.phone && app.phone.toLowerCase().includes(q)) ||
      resolveBranchLabel(app.branchId).toLowerCase().includes(q) ||
      (app.groupName && app.groupName.toLowerCase().includes(q)) ||
      (app.centerName && app.centerName.toLowerCase().includes(q)) ||
      (app.loanProduct && app.loanProduct.toLowerCase().includes(q)) ||
      (rej ? rej.reason.toLowerCase().includes(q) || rej.rejectedStage.toLowerCase().includes(q) : false);

    if (!matchesSearch) return false;
    if (isViewingRejectionList) return true;

    const wfStage = resolveApplicantWorkflowStage(app);

    if (stageFilter === 'pending') return wfStage === 'PENDING_CM_VERIFICATION';
    if (stageFilter === 'customer') return wfStage === 'PENDING_CM_VERIFICATION' && app.customerVerificationStatus === 'Pending';
    if (stageFilter === 'kyc') return wfStage === 'PENDING_CM_VERIFICATION' && app.kycStatus === 'Pending';
    if (stageFilter === 'docs') return wfStage === 'PENDING_CM_VERIFICATION' && (app.documentStatus === 'Pending' || app.documentStatus === 'Incomplete');
    if (stageFilter === 'recommend') return wfStage === 'PENDING_CM_VERIFICATION' && app.recommendationStatus === 'Pending';
    if (stageFilter === 'approval') {
      return (
        wfStage === 'PENDING_CM_VERIFICATION' &&
        app.finalApprovalStatus === 'Pending' &&
        app.customerVerificationStatus === 'Verified' &&
        app.kycStatus === 'Verified' &&
        app.documentStatus === 'Verified' &&
        app.recommendationStatus === 'Approved'
      );
    }
    if (stageFilter === 'approved') {
      return (
        wfStage === 'PENDING_BM_VERIFICATION' ||
        wfStage === 'PENDING_ADMIN_APPROVAL' ||
        wfStage === 'READY_FOR_DISBURSEMENT' ||
        wfStage === 'DISBURSED'
      );
    }
    if (stageFilter === 'returned') {
      return wfStage === 'RETURNED_FOR_CORRECTION' && app.returnedToRole === 'field_officer';
    }

    return true;
  });

  // Auto-expand single search match (e.g. deep-linked from CreditDashboard)
  useEffect(() => {
    if (searchQuery.trim() && filteredApplicants.length === 1) {
      setExpandedCustomerId(filteredApplicants[0].id);
    }
  }, [searchQuery, filteredApplicants.length]);

  const filterChips: { id: UnifiedStageFilter; label: string; count: number }[] = [
    { id: 'pending', label: 'Pending Review', count: stageCounts.pending },
    { id: 'customer', label: '1. Customer', count: stageCounts.customer },
    { id: 'kyc', label: '2. KYC', count: stageCounts.kyc },
    { id: 'docs', label: '3. Documents', count: stageCounts.docs },
    { id: 'recommend', label: '4. Appraisal', count: stageCounts.recommend },
    { id: 'approval', label: '5. Final Approval Ready', count: stageCounts.approval },
    { id: 'approved', label: 'Approved', count: stageCounts.approved },
    { id: 'returned', label: 'Returned to Officer', count: stageCounts.returned },
    { id: 'all', label: 'All Applications', count: stageCounts.all },
    { id: 'rejected', label: 'Rejection List', count: stageCounts.rejected },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 font-body pb-16 w-full min-w-0 max-w-full">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight">
              {effectiveWorkspaceSection === 'groups'
                ? 'Group Loans & Collection Groups'
                : isViewingRejectionList
                ? 'Rejection List'
                : 'Loan Verification & Approval'}
            </h1>
            <span className="font-manrope tabular-nums px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80">
              {filteredApplicants.length} {filteredApplicants.length === 1 ? 'Application' : 'Applications'}
            </span>
            <BranchSwitchPill allowAllForAdmin pendingSource="group" />
          </div>
          <p className="text-[13px] text-slate-500 mt-0.5">
            {effectiveWorkspaceSection === 'groups'
              ? 'Unified Credit Manager workspace for branch collection groups, field officer allocation, and group loan plans'
              : isViewingRejectionList
              ? 'Rejected loan applications with complete audit history, rejection reason, and date'
              : 'Click any customer card to expand all five verification & approval stages inline without switching pages'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setWorkspaceSection('verification');
                setActiveTab('customer');
                if (stageFilter === 'rejected') setStageFilter('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                effectiveWorkspaceSection === 'verification' && !isViewingRejectionList
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Verification &amp; Approvals
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkspaceSection('verification');
                setActiveTab('rejected');
                setStageFilter('rejected');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                effectiveWorkspaceSection === 'verification' && isViewingRejectionList
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-rose-700'
              }`}
            >
              <span>Rejection List</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-manrope tabular-nums font-bold ${
                  effectiveWorkspaceSection === 'verification' && isViewingRejectionList
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {rejectedApplicants.length}
              </span>
            </button>
            {!isCreditManagerOnly && (
              <button
                type="button"
                onClick={() => setWorkspaceSection('groups')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  effectiveWorkspaceSection === 'groups'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                Collection Groups
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 text-xs font-semibold shadow-2xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} className="text-slate-500" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </div>

      {effectiveWorkspaceSection === 'groups' && !isCreditManagerOnly ? (
        <BranchCollectionGroupsPanel embedded externalBranchId={activeBranchId || 'all'} />
      ) : (
        <>
          {/* Global Search & Multi-Criteria Filter Strip */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="relative md:col-span-6">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search Customer Name, Customer ID, Application ID, Mobile, Branch..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50/80 border border-slate-200/90 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0B1F3A]/40 focus:bg-white transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full cursor-pointer"
                    title="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="md:col-span-3">
                <select
                  value={branchFilterLocal}
                  onChange={(e) => setBranchFilterLocal(e.target.value)}
                  aria-label="Filter by Branch"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]/40 focus:bg-white cursor-pointer"
                >
                  <option value="all">All Branches ({distinctBranches.length})</option>
                  {distinctBranches.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={loanTypeFilter}
                  onChange={(e) => setLoanTypeFilter(e.target.value)}
                  aria-label="Filter by Loan Type"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]/40 focus:bg-white cursor-pointer"
                >
                  <option value="all">All Loan Types ({distinctLoanTypes.length})</option>
                  {distinctLoanTypes.map((lt) => (
                    <option key={lt} value={lt}>
                      {lt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Stage & Status Filter Pills with Live Counts */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
              {filterChips.map((chip) => {
                const isSelected = stageFilter === chip.id;
                const isRejChip = chip.id === 'rejected';
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setStageFilter(chip.id);
                      setActiveTab(isRejChip ? 'rejected' : 'customer');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? isRejChip
                          ? 'bg-rose-700 text-white'
                          : 'bg-[#0B1F3A] text-white'
                        : isRejChip
                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums font-bold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : isRejChip
                          ? 'bg-white text-rose-700 border border-rose-200'
                          : 'bg-white text-slate-600 border border-slate-200/80'
                      }`}
                    >
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unified Customer Application List */}
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white p-6 rounded-2xl border border-slate-200/90 animate-pulse space-y-3">
                  <div className="h-5 bg-slate-200 rounded w-48" />
                  <div className="h-4 bg-slate-200 rounded w-2/3" />
                </div>
              ))}
            </div>
          ) : hasError ? (
            <div className="bg-white p-8 rounded-2xl border border-rose-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-500 mx-auto flex items-center justify-center">
                <AlertCircle size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">Unable to load loan applications</h3>
              <button
                type="button"
                onClick={refreshList}
                className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#15345E] text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredApplicants.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                {isViewingRejectionList ? <ShieldAlert size={20} /> : <Users size={20} />}
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                {isViewingRejectionList ? 'No rejected applications' : 'No matching loan applications'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isViewingRejectionList
                  ? 'Applications rejected by Credit Manager will appear here with rejection reason, date, and audit history.'
                  : 'Try adjusting your search query or stage/branch/loan type filters.'}
              </p>
              {(searchQuery || stageFilter !== 'all' || branchFilterLocal !== 'all' || loanTypeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStageFilter('all');
                    setActiveTab('customer');
                    setBranchFilterLocal('all');
                    setLoanTypeFilter('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#15345E] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={13} /> Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApplicants.map((app) => (
                <UnifiedCustomerWorkflowCard
                  key={app.id}
                  applicant={app}
                  branchLabel={resolveBranchLabel(app.branchId)}
                  isExpanded={expandedCustomerId === app.id}
                  canAct={isCreditManager}
                  isProcessingAction={isProcessingAction}
                  defaultOpenStage={
                    stageFilter === 'customer' ||
                    stageFilter === 'kyc' ||
                    stageFilter === 'docs' ||
                    stageFilter === 'recommend' ||
                    stageFilter === 'approval'
                      ? stageFilter
                      : undefined
                  }
                  onToggleExpand={() =>
                    setExpandedCustomerId((prev) => (prev === app.id ? null : app.id))
                  }
                  onEditCustomer={handleOpenEditModal}
                  onPreviewKycDoc={handleViewKycDocument}
                  onPreviewImage={(title, url, docName) => {
                    setPreviewZoom(1);
                    setPreviewRotation(0);
                    setIsTabMinimized(false);
                    setPreviewDocument({
                      title,
                      url,
                      docName: docName || title,
                      customerName: app.customerName,
                      applicant: app,
                    });
                  }}
                  onDownloadDoc={downloadDocumentFile}
                  onStageCustomerAction={handleStageCustomerAction}
                  onStageKycAction={handleStageKycAction}
                  onToggleSingleDoc={handleToggleDocItem}
                  onOpenDocRejectModal={(targetApp, doc) => {
                    setDocRejectModal({
                      isOpen: true,
                      applicantId: targetApp.id,
                      docId: doc.id,
                      docName: doc.name,
                      customerName: targetApp.customerName,
                      isCurrentlyRejected: doc.status === 'rejected',
                    });
                    setDocRejectReason(doc.remarks || '');
                  }}
                  onStageDocsAction={handleStageDocsAction}
                  onStageRecommendAction={handleStageRecommendAction}
                  onStageFinalApprovalAction={handleStageFinalApprovalAction}
                  onRequestCorrection={handleRequestCorrection}
                />
              ))}
            </div>
          )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* FLOATING DOCUMENT POP-UP TAB */}
      {/* ══════════════════════════════════════════════════════ */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {previewDocument && (
            <motion.div
              key="floating-document-tab"
              initial={{ opacity: 0, y: 30, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className={`fixed z-[99999] transition-all duration-200 flex flex-col bg-white rounded-2xl shadow-[0_20px_60px_-10px_rgba(11,31,58,0.35),0_0_0_1px_rgba(11,31,58,0.12)] border border-slate-300 overflow-hidden select-none ${
                isTabMaximized
                  ? 'top-4 bottom-4 left-4 right-4 sm:top-8 sm:bottom-8 sm:left-12 sm:right-12'
                  : isTabMinimized
                  ? 'bottom-5 right-5 w-80 sm:w-96 shadow-xl'
                  : 'bottom-5 right-5 w-[460px] sm:w-[520px] max-w-[calc(100vw-24px)]'
              }`}
            >
              <div className="bg-[#0B1F3A] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black uppercase tracking-wider truncate text-white">
                        {previewDocument.docName || previewDocument.title}
                      </span>
                      {previewDocument.customerName && (
                        <span className="text-[10.5px] text-slate-300 font-semibold truncate hidden sm:inline">
                          • {previewDocument.customerName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {previewDocument.docCategory === 'aadhaar' && previewDocument.applicant && (
                    <div className="flex items-center bg-white/15 p-0.5 rounded-lg border border-white/10 shrink-0 gap-0.5 mr-1">
                      <button
                        type="button"
                        onClick={() => handleViewKycDocument(previewDocument.applicant!, 'aadhaar', 'front')}
                        className={`px-2 py-0.5 rounded text-[10.5px] font-extrabold transition-all cursor-pointer ${
                          previewDocument.currentSide === 'front'
                            ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-xs'
                            : 'text-slate-200 hover:text-white'
                        }`}
                      >
                        Front
                      </button>
                      <button
                        type="button"
                        onClick={() => handleViewKycDocument(previewDocument.applicant!, 'aadhaar', 'back')}
                        className={`px-2 py-0.5 rounded text-[10.5px] font-extrabold transition-all cursor-pointer ${
                          previewDocument.currentSide === 'back'
                            ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-xs'
                            : 'text-slate-200 hover:text-white'
                        }`}
                      >
                        Back
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsTabMinimized(!isTabMinimized)}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    {isTabMinimized ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                  </button>

                  {!isTabMinimized && (
                    <button
                      type="button"
                      onClick={() => setIsTabMaximized(!isTabMaximized)}
                      className="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer hidden sm:block"
                    >
                      <Maximize2 size={13} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPreviewDocument(null);
                      setIsTabMinimized(false);
                      setIsTabMaximized(false);
                    }}
                    className="p-1.5 rounded-lg hover:bg-rose-500/30 text-rose-300 hover:text-white transition-colors cursor-pointer ml-0.5"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {!isTabMinimized && (
                <>
                  <div className={`relative bg-slate-900 flex items-center justify-center p-3 overflow-hidden ${
                    isTabMaximized ? 'flex-1 min-h-[400px]' : 'min-h-[240px] max-h-[50vh]'
                  }`}>
                    <img
                      src={previewDocument.url}
                      alt={previewDocument.title}
                      onDoubleClick={() => setPreviewZoom((z) => (z > 1 ? 1 : 1.5))}
                      style={{
                        transform: `scale(${previewZoom}) rotate(${previewRotation}deg)`,
                        transition: 'transform 0.2s cubic-bezier(0.2, 0, 0, 1)',
                      }}
                      className={`${
                        isTabMaximized ? 'max-w-full max-h-[70vh]' : 'max-w-full max-h-[46vh]'
                      } object-contain rounded-lg shadow-md select-none border border-white/10`}
                    />
                  </div>

                  <div className="bg-[#FAFBFD] border-t border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono">
                      <span className="font-bold text-[#0B1F3A]">{previewDocument.applicant?.customerId || 'KYC PROOF'}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        <ZoomOut size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom(1)}
                        className="px-1.5 py-0.5 rounded-lg hover:bg-slate-200 text-slate-700 font-mono text-[10.5px] font-bold cursor-pointer"
                      >
                        {Math.round(previewZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        <ZoomIn size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewRotation((r) => (r + 90) % 360)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        <RotateCw size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => window.open(previewDocument.url, '_blank')}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer hidden sm:block"
                      >
                        <ExternalLink size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cleanTitle = previewDocument.title || 'document';
                          const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '_');
                          downloadDocumentFile(
                            {
                              fileName: previewDocument.fileName || `${slug}.jpg`,
                              fileUrl: previewDocument.url,
                              name: cleanTitle,
                            },
                            previewDocument.customerName || cleanTitle
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 cursor-pointer shadow-2xs"
                      >
                        <Download size={12} />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Document Rejection Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {docRejectModal?.isOpen && (
            <motion.div
              key="doc-reject-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDocRejectModal(null)}
              className="fixed inset-0 z-[99999] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white rounded-2xl overflow-hidden shadow-2xl max-w-lg w-full font-body cursor-default border border-slate-200"
              >
                <div className="bg-[#0B1F3A] px-6 py-4 flex items-center justify-between text-white border-b border-white/10">
                  <span className="text-sm font-extrabold uppercase tracking-wider">
                    {docRejectModal.isCurrentlyRejected ? 'Edit Document Rejection' : 'Reject Document'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDocRejectModal(null)}
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-6 space-y-4">
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#0B1F3A] uppercase">{docRejectModal.docName}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Customer: <strong className="text-[#0B1F3A]">{docRejectModal.customerName}</strong>
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Credit Manager Rejection Remarks:</label>
                    <textarea
                      rows={3}
                      value={docRejectReason}
                      onChange={(e) => setDocRejectReason(e.target.value)}
                      placeholder="Enter concise reason for rejection..."
                      className="w-full p-3 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-red-500 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2.5">
                  {docRejectModal.isCurrentlyRejected ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleToggleDocItem(docRejectModal.applicantId, docRejectModal.docId, 'pending');
                        setDocRejectModal(null);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs cursor-pointer"
                    >
                      Reset to Pending
                    </button>
                  ) : (
                    <div />
                  )}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDocRejectModal(null)}
                      className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleToggleDocItem(
                          docRejectModal.applicantId,
                          docRejectModal.docId,
                          'rejected',
                          docRejectReason.trim() || 'Document discrepancy flagged'
                        );
                        setDocRejectModal(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <X size={14} /> Confirm Rejection
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* EDIT APPLICANT MODAL */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {editModalApplicant && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
              onClick={() => setEditModalApplicant(null)}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
              >
                <div className="bg-[#0B1F3A] px-5 py-4 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
                      <Edit2 size={16} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold uppercase tracking-wide">Edit Applicant Details</h3>
                      <p className="text-xs text-slate-300">
                        {editModalApplicant.customerName} • <span className="font-mono text-[#D4AF37] font-bold">{editModalApplicant.customerId}</span> ({editModalApplicant.id})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditModalApplicant(null)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Full Name</label>
                      <input
                        type="text"
                        value={editFormData.customerName || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, customerName: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Father / Spouse Name</label>
                      <input
                        type="text"
                        value={editFormData.fatherOrSpouseName || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, fatherOrSpouseName: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Primary Mobile</label>
                      <input
                        type="tel"
                        maxLength={10}
                        value={editFormData.phone || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, phone: e.target.value.replace(/\D/g, '') }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Alternate Phone</label>
                      <input
                        type="tel"
                        maxLength={10}
                        value={editFormData.alternatePhone || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, alternatePhone: e.target.value.replace(/\D/g, '') }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-[#0B1F3A]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Residential Street Address</label>
                      <input
                        type="text"
                        value={editFormData.address || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, address: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">City / Village</label>
                      <input
                        type="text"
                        value={editFormData.city || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, city: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Primary Occupation</label>
                      <input
                        type="text"
                        value={editFormData.occupation || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, occupation: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Monthly Income (₹)</label>
                      <input
                        type="number"
                        value={editFormData.monthlyIncome ?? ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, monthlyIncome: parseEditableNumber(e.target.value) === '' ? undefined : Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Monthly Expenses (₹)</label>
                      <input
                        type="number"
                        value={editFormData.monthlyExpenses ?? ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, monthlyExpenses: parseEditableNumber(e.target.value) === '' ? undefined : Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Requested Principal Loan (₹)</label>
                      <input
                        type="number"
                        value={editFormData.loanAmount ?? ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, loanAmount: parseEditableNumber(e.target.value) === '' ? undefined : Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Loan Tenor (Weeks)</label>
                      <input
                        type="number"
                        value={editFormData.tenorWeeks ?? ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, tenorWeeks: parseEditableNumber(e.target.value) === '' ? undefined : Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Proposed EMI (₹)</label>
                      <input
                        type="number"
                        value={editFormData.proposedEmi ?? ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, proposedEmi: parseEditableNumber(e.target.value) === '' ? undefined : Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-emerald-700"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Loan Purpose</label>
                      <input
                        type="text"
                        value={editFormData.loanPurpose || ''}
                        onChange={(e) => setEditFormData(prev => ({ ...prev, loanPurpose: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
                      />
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditModalApplicant(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingEdit}
                    onClick={handleSaveEditModal}
                    className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#162D4A] text-white text-xs font-extrabold uppercase tracking-wider shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save size={14} />
                    <span>{isSavingEdit ? 'Saving Changes...' : 'Save Corrections'}</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
      <ReturnForCorrectionModal
        isOpen={Boolean(returnModalState?.isOpen)}
        customerName={returnModalState?.app.customerName || ''}
        applicationId={returnModalState?.app.id || ''}
        targetRoleLabel={`Field Officer (${returnModalState?.app.registeredBy || 'CRO'})`}
        stageLabel={
          returnModalState?.stage === 'customer'
            ? 'Stage 1 — Customer Verification'
            : returnModalState?.stage === 'kyc'
            ? 'Stage 2 — KYC Verification'
            : returnModalState?.stage === 'docs'
            ? 'Stage 3 — Document Verification'
            : returnModalState?.stage === 'recommend'
            ? 'Stage 4 — Loan Recommendation'
            : 'Stage 5 — Customer Final Approval'
        }
        initialNotes={returnModalState?.initialNotes || ''}
        isSubmitting={isProcessingAction}
        onCancel={() => setReturnModalState(null)}
        onSend={handleConfirmReturnToCro}
      />

        </>
      )}
    </motion.div>
  );
};

export default CreditVerificationPage;
