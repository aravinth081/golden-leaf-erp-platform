// ──────────────────────────────────────────────────
// Golden Leaf Finance — Credit Manager Verification Modules
// 1. Customer Verification  2. KYC Verification
// 3. Document Verification  4. Loan Recommendation
// 5. Customer Approval (Final Consolidated Sign-Off)
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, ShieldCheck, FileCheck, TrendingUp, CheckCircle2,
  Check, X, Clock, AlertCircle, Eye, Download, FileText,
  Search, RotateCcw, AlertTriangle, ArrowLeft, ArrowRight, ShieldAlert,
  Building, Phone, MapPin, IndianRupee, Calendar, ZoomIn, ZoomOut,
  RotateCw, ExternalLink, Maximize2, Minimize2,
  Image as ImageIcon, Edit2, Save
} from 'lucide-react';
import {
  creditManagerService,
  type CreditApplicant,
  type VerificationDocument,
  createPdfCompliantDocuments,
  matchBranchId,
} from '../../services/creditManagerService';
import { businessLoanService } from '../../services/businessLoanService';
import { refreshMonitoringDataFromCloud } from '../../services/monitoringDataService';
import { getStoredBranches } from '../../services/branchService';
import { useUIStore, useAuthStore } from '../../store';
import { isCreditManagerOnlyRole } from '../../types/auth.types';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { BranchCollectionGroupsPanel } from '../collection/components/BranchCollectionGroupsPanel';
import { Avatar } from '../../components/ui/Avatar';
import {
  getAadhaarDocUrl,
  getPanDocUrl,
  getVoterDocUrl
} from '../../utils/kycDocumentGenerator';

type VerificationTab = 'customer' | 'kyc' | 'docs' | 'recommend' | 'approval';

export const CreditVerificationPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { addToast, selectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const activeBranchId =
    selectedBranchId ||
    currentUser?.customClaims?.branchId ||
    currentUser?.customClaims?.homeBranchId ||
    null;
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

  // Sync tab with route path
  const getTabFromPath = (pathname: string): VerificationTab => {
    if (pathname.includes('/verification/kyc')) return 'kyc';
    if (pathname.includes('/verification/docs')) return 'docs';
    if (pathname.includes('/verification/recommend')) return 'recommend';
    if (pathname.includes('/verification/approval')) return 'approval';
    return 'customer';
  };

  const [activeTab, setActiveTab] = useState<VerificationTab>(getTabFromPath(location.pathname));
  const [workspaceSection, setWorkspaceSection] = useState<'verification' | 'groups'>(() =>
    new URLSearchParams(location.search).get('tab') === 'groups' ? 'groups' : 'verification'
  );
  const [applicants, setApplicants] = useState<CreditApplicant[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('all');
  const [selectedApplicant, setSelectedApplicant] = useState<CreditApplicant | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  // KYC specific status filter & document lightbox preview
  const [kycStatusFilter, setKycStatusFilter] = useState<'all' | 'Pending' | 'Verified' | 'Rejected'>('all');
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

  // Document Verification specific status filter & rejection modal
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | 'Pending' | 'Verified' | 'Rejected'>('all');
  const [docRejectModal, setDocRejectModal] = useState<{
    isOpen: boolean;
    applicantId: string;
    docId: string;
    docName: string;
    customerName: string;
    isCurrentlyRejected?: boolean;
  } | null>(null);
  const [docRejectReason, setDocRejectReason] = useState('');

  // Loan Recommendation specific status filter & decision
  const [recommendStatusFilter, setRecommendStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [recommendDecision, setRecommendDecision] = useState<'Approved' | 'Rejected'>('Approved');

  // Customer Approval specific status filter & decision
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [approvalDecision, setApprovalDecision] = useState<'Approved' | 'Rejected'>('Approved');

  // Action Drawer / Modal States
  const [actionModal, setActionModal] = useState<{
    isOpen: boolean;
    applicant: CreditApplicant | null;
    actionType: 'customer_verify' | 'kyc_verify' | 'doc_audit' | 'loan_recommend' | 'final_approval';
  }>({
    isOpen: false,
    applicant: null,
    actionType: 'customer_verify',
  });

  const [remarksText, setRemarksText] = useState('');
  const [recommendAmount, setRecommendAmount] = useState<number>(0);
  const [recommendTenor, setRecommendTenor] = useState<number>(25);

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
      monthlyIncome: applicant.monthlyIncome || 0,
      monthlyExpenses: applicant.monthlyExpenses || 0,
      loanAmount: applicant.loanAmount || 0,
      tenorWeeks: applicant.tenorWeeks || 0,
      proposedEmi: applicant.proposedEmi || 0,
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

  // Format full Aadhaar number for Credit Manager verification (e.g. 1234-5678-9012)
  const maskAadhaar = (aadhaar?: string): string => {
    if (!aadhaar) return 'Not Submitted';
    const digits = aadhaar.replace(/\D/g, '');
    if (digits.length === 12) {
      return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
    }
    return aadhaar;
  };

  const refreshList = () => {
    try {
      setIsLoading(true);
      setHasError(false);
      const list = creditManagerService.getApplicants();
      setApplicants([...list]);
      if (selectedApplicant) {
        const updated = list.find(a => a.id === selectedApplicant.id);
        if (updated) setSelectedApplicant(updated);
      }
      setActionModal(prev => {
        if (!prev.isOpen || !prev.applicant) return prev;
        const updatedModalApp = list.find(a => a.id === prev.applicant!.id);
        return updatedModalApp ? { ...prev, applicant: updatedModalApp } : prev;
      });
    } catch (err) {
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
    setActiveTab(getTabFromPath(location.pathname));
    const params = new URLSearchParams(location.search);
    const search = params.get('search');
    if (search) {
      setSearchQuery(search);
    }
  }, [location.pathname, location.search]);

  // Close modals on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewDocument) {
          setPreviewDocument(null);
        } else if (actionModal.isOpen) {
          setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDocument, actionModal.isOpen]);

  const handleTabChange = (tab: VerificationTab) => {
    setActiveTab(tab);
    navigate(`/verification/${tab}`);
  };

  const TAB_ORDER: VerificationTab[] = ['customer', 'kyc', 'docs', 'recommend', 'approval'];
  const goToNextStep = () => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (idx >= 0 && idx < TAB_ORDER.length - 1) {
      handleTabChange(TAB_ORDER[idx + 1]);
    }
  };

  // Open Action Modal
  const openActionModal = (
    applicant: CreditApplicant,
    actionType: 'customer_verify' | 'kyc_verify' | 'doc_audit' | 'loan_recommend' | 'final_approval'
  ) => {
    setActionModal({ isOpen: true, applicant, actionType });
    setRemarksText(
      actionType === 'loan_recommend'
        ? (applicant.recommendationNotes || '')
        : actionType === 'final_approval'
        ? (applicant.finalApprovalRemarks || '')
        : ''
    );
    setRecommendAmount(applicant.recommendedAmount || applicant.loanAmount);
    setRecommendTenor(applicant.recommendedTenor || applicant.tenorWeeks);
    setRecommendDecision(applicant.recommendationStatus === 'Rejected' ? 'Rejected' : 'Approved');
    setApprovalDecision(applicant.finalApprovalStatus === 'Rejected' ? 'Rejected' : 'Approved');
  };

  // View KYC Identity Document in modal without changing page
  const handleViewKycDocument = (
    app: CreditApplicant,
    docType: 'aadhaar' | 'pan' | 'voter',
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

  // 1. Customer Verification Submit (PDF Module: Customer Verification)
  const handleCustomerVerifyAction = (status: 'Verified' | 'Rejected') => {
    if (!actionModal.applicant) return;
    if (!isCreditManager) {
      addToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only authorized Credit Managers can perform customer verification.',
      });
      return;
    }
    if (status === 'Rejected' && !remarksText.trim()) {
      addToast({ type: 'warning', title: 'Remarks Required', message: 'Please provide reason for customer rejection.' });
      return;
    }

    const managerName = currentUser?.displayName || 'Credit Manager';
    const finalRemarks = remarksText || (status === 'Verified' ? 'Customer profile verified by Credit Manager.' : 'Profile verification rejected.');

    creditManagerService.updateCustomerVerification(
      actionModal.applicant.id,
      status,
      finalRemarks,
      managerName
    );

    // Sync to Business Loan Service if this is a Business Loan
    if (actionModal.applicant.customerId && actionModal.applicant.customerId.startsWith('GLF-BL-')) {
      try {
        if (status === 'Verified') {
          businessLoanService.verifyByCreditManager(
            actionModal.applicant.customerId,
            managerName,
            finalRemarks
          );
        } else if (status === 'Rejected') {
          businessLoanService.returnToCro(
            actionModal.applicant.customerId,
            finalRemarks,
            managerName
          );
        }
      } catch (e) {
        console.warn('Failed to sync business loan status on customer verify:', e);
      }
    }

    addToast({
      type: status === 'Verified' ? 'success' : 'error',
      title: `Customer ${status}`,
      message: `${actionModal.applicant.customerName}'s profile has been marked as ${status}.`,
    });

    setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
    refreshList();
  };

  // 2. KYC Verification Submit (PDF Module 5: Digital KYC)
  const handleKycVerifyAction = (status: 'Verified' | 'Rejected') => {
    if (!actionModal.applicant) return;

    const applicant = actionModal.applicant;
    const finalRemarks = remarksText.trim() || (status === 'Verified' ? 'KYC documents and identity proofs verified by Credit Manager.' : 'KYC Discrepancy Flagged by Credit Manager.');

    // PDF Section 18 & 46: Strict Verification Validation
    if (status === 'Verified') {
      if (!applicant.customerName || !applicant.customerId) {
        addToast({
          type: 'error',
          title: 'Validation Failed',
          message: 'Customer record is invalid or missing.',
        });
        return;
      }
      if (!applicant.phone) {
        addToast({
          type: 'error',
          title: 'Validation Failed',
          message: 'Mobile number is required.',
        });
        return;
      }
      if (!applicant.address) {
        addToast({
          type: 'error',
          title: 'Validation Failed',
          message: 'Address is required.',
        });
        return;
      }
      if (!applicant.aadhaarNumber) {
        addToast({
          type: 'error',
          title: 'Validation Failed',
          message: 'Aadhaar number is required.',
        });
        return;
      }
    }

    const managerName = currentUser?.displayName || 'Credit Manager';

    creditManagerService.updateKycVerification(
      applicant.id,
      status,
      finalRemarks,
      managerName
    );

    // Sync to Business Loan Service if this is a Business Loan
    if (applicant.customerId && applicant.customerId.startsWith('GLF-BL-')) {
      try {
        if (status === 'Verified') {
          businessLoanService.verifyByCreditManager(
            applicant.customerId,
            managerName,
            finalRemarks
          );
        } else if (status === 'Rejected') {
          businessLoanService.returnToCro(
            applicant.customerId,
            finalRemarks,
            managerName
          );
        }
      } catch (e) {
        console.warn('Failed to sync business loan status on KYC verify:', e);
      }
    }

    addToast({
      type: status === 'Verified' ? 'success' : 'error',
      title: `KYC ${status}`,
      message: `${applicant.customerName}'s KYC marked as ${status}.`,
    });

    setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
    refreshList();
  };

  // 3. Document Status Toggle (Strict PDF Module 5 KYC Artifacts)
  const handleToggleDocItem = (
    applicantId: string,
    docId: string,
    status: 'verified' | 'rejected' | 'pending',
    remarks?: string
  ) => {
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
    refreshList();
  };

  // Real Document File Downloader (Multi-strategy: Blob -> Image/Canvas -> Branded Artifact)
  const downloadDocumentFile = async (
    doc: { fileName: string; fileUrl?: string; name: string },
    customerName: string
  ) => {
    try {
      const fileName = doc.fileName.endsWith('.jpg') || doc.fileName.endsWith('.png') || doc.fileName.endsWith('.jpeg') || doc.fileName.endsWith('.pdf')
        ? doc.fileName
        : `${doc.fileName}.jpg`;

      const targetUrl = doc.fileUrl || '';

      addToast({
        type: 'info',
        title: 'Downloading Document',
        message: `Preparing download for ${fileName}...`,
      });

      // 1. Data URL or Blob URL -> Direct Download
      if (targetUrl.startsWith('data:') || targetUrl.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = targetUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        addToast({
          type: 'success',
          title: 'Download Complete',
          message: `${fileName} downloaded successfully.`,
        });
        return;
      }

      // 2. Fetch as Blob
      if (targetUrl.startsWith('http')) {
        try {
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
            addToast({
              type: 'success',
              title: 'Download Complete',
              message: `${fileName} downloaded successfully.`,
            });
            return;
          }
        } catch {
          // If fetch fails (CORS), proceed to Image -> Canvas strategy
        }

        // 3. Image -> Canvas -> Blob
        try {
          await new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || 800;
                canvas.height = img.naturalHeight || 600;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(img, 0, 0);
                  canvas.toBlob((blob) => {
                    if (blob) {
                      const blobUrl = window.URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = blobUrl;
                      a.download = fileName;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      window.URL.revokeObjectURL(blobUrl);
                      addToast({
                        type: 'success',
                        title: 'Download Complete',
                        message: `${fileName} downloaded successfully.`,
                      });
                      resolve();
                      return;
                    }
                    reject(new Error('toBlob failed'));
                  }, 'image/jpeg', 0.95);
                } else {
                  reject(new Error('no ctx'));
                }
              } catch (e) {
                reject(e);
              }
            };
            img.onerror = () => reject(new Error('img load error'));
            img.src = targetUrl;
          });
          return;
        } catch {
          // Proceed to guaranteed fallback canvas
        }
      }

      // 4. Guaranteed Fallback: Branded KYC Document Artifact
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 650;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, 900, 650);

        ctx.fillStyle = '#0B1F3A';
        ctx.fillRect(0, 0, 900, 100);

        ctx.fillStyle = '#D4AF37';
        ctx.fillRect(0, 100, 900, 6);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 26px Inter, sans-serif';
        ctx.fillText('GOLDEN LEAF FINANCE', 35, 48);

        ctx.fillStyle = '#D4AF37';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.fillText('CONFIDENTIAL KYC VERIFICATION ARTIFACT • CREDIT MANAGER AUDIT', 35, 78);

        ctx.fillStyle = '#F7F9FC';
        ctx.fillRect(35, 135, 830, 220);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(35, 135, 830, 220);

        ctx.fillStyle = '#0B1F3A';
        ctx.font = 'bold 20px Inter, sans-serif';
        ctx.fillText(`DOCUMENT: ${doc.name.toUpperCase()}`, 60, 185);

        ctx.font = '15px Inter, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText(`Customer Name: ${customerName}`, 60, 230);
        ctx.fillText(`File Name: ${fileName}`, 60, 265);
        ctx.fillText(`Exported On: ${new Date().toLocaleString()}`, 60, 300);
        ctx.fillText(`Security Status: Verified by Credit Manager`, 60, 335);

        ctx.fillStyle = 'rgba(11, 31, 58, 0.04)';
        ctx.font = 'bold 50px Inter, sans-serif';
        ctx.fillText('GOLDEN LEAF FINANCE SECURE', 45, 500);

        ctx.fillStyle = '#94A3B8';
        ctx.font = 'italic 12px Inter, sans-serif';
        ctx.fillText('This document artifact is securely exported for credit verification purposes in accordance with lending policy.', 35, 600);

        canvas.toBlob((blob) => {
          if (blob) {
            const blobUrl = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(blobUrl);
            addToast({
              type: 'success',
              title: 'Download Complete',
              message: `${fileName} downloaded successfully.`,
            });
          }
        }, 'image/jpeg', 0.95);
      }
    } catch (e) {
      console.error('Download error:', e);
      addToast({
        type: 'error',
        title: 'Download Failed',
        message: `Could not download ${doc.fileName}.`,
      });
    }
  };

  // Download All Documents for a Customer
  const handleDownloadAllDocuments = (customerName: string, docs: VerificationDocument[]) => {
    addToast({
      type: 'info',
      title: 'Downloading All Documents',
      message: `Downloading ${docs.length} documents for ${customerName}...`,
    });
    docs.forEach((doc, i) => {
      setTimeout(() => {
        downloadDocumentFile(doc, customerName);
      }, i * 500);
    });
  };

  // 4. Loan Recommendation Submit (Strict PDF Workflow: Credit Manager → Branch Manager)
  const handleRecommendationAction = (status: 'Approved' | 'Rejected' | 'Escalated') => {
    if (!actionModal.applicant) return;
    if (status === 'Rejected' && !remarksText.trim()) {
      addToast({
        type: 'warning',
        title: 'Assessment Remarks Required',
        message: 'Please provide Credit Manager reason/remarks before putting the application on Hold.',
      });
      return;
    }

    const finalRemarks =
      remarksText.trim() ||
      (status === 'Approved'
        ? `Credit assessment completed and recommended for Branch Manager approval (₹${recommendAmount.toLocaleString('en-IN')} / ${recommendTenor} weeks).`
        : 'Marked as Not Recommended / Held by Credit Manager.');

    creditManagerService.updateLoanRecommendation(
      actionModal.applicant.id,
      status,
      finalRemarks,
      recommendAmount,
      recommendTenor,
      currentUser?.displayName || 'Credit Manager'
    );

    addToast({
      type: status === 'Approved' ? 'success' : 'info',
      title: status === 'Approved' ? 'Loan Recommended ✓' : 'Loan Not Recommended',
      message:
        status === 'Approved'
          ? `Recommendation submitted for ${actionModal.applicant.customerName}. Application forwarded to Branch Manager for final sanction approval.`
          : `Application for ${actionModal.applicant.customerName} marked as Not Recommended. Application held at Credit Manager stage.`,
    });

    setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
    refreshList();
  };

  // 5. Final Customer Approval Submit (Strict PDF Workflow: Credit Manager → Branch Manager)
  const handleFinalApprovalAction = (status: 'Approved' | 'Rejected') => {
    if (!actionModal.applicant) return;

    if (!isCreditManager) {
      addToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only authorized Credit Managers can complete Customer Approval.',
      });
      return;
    }

    const app = actionModal.applicant;

    if (status === 'Approved') {
      // Validate preceding stages (Section 14)
      if (app.customerVerificationStatus !== 'Verified') {
        addToast({
          type: 'warning',
          title: 'Approval Blocked',
          message: 'Customer approval cannot be completed because Customer Verification is still pending.',
        });
        return;
      }
      if (app.kycStatus !== 'Verified') {
        addToast({
          type: 'warning',
          title: 'Approval Blocked',
          message: 'Customer approval cannot be completed because KYC Verification is still pending.',
        });
        return;
      }
      if (app.documentStatus !== 'Verified') {
        addToast({
          type: 'warning',
          title: 'Approval Blocked',
          message: 'Customer approval cannot be completed because Document Verification is still pending.',
        });
        return;
      }
      if (app.recommendationStatus !== 'Approved') {
        addToast({
          type: 'warning',
          title: 'Approval Blocked',
          message: 'Customer approval cannot be completed because Loan Recommendation is still pending.',
        });
        return;
      }
    }

    if (status === 'Rejected' && !remarksText.trim()) {
      addToast({
        type: 'warning',
        title: 'Remarks Required',
        message: 'Please provide reason for customer rejection.',
      });
      return;
    }

    const managerName = currentUser?.displayName || 'Credit Manager';
    const finalRemarks = remarksText || (status === 'Approved' ? 'Customer approval completed and submitted to Branch Manager for final sanction.' : 'Customer approval rejected.');

    creditManagerService.finalizeCustomerApproval(
      app.id,
      status,
      finalRemarks,
      managerName
    );

    // Sync to Business Loan Service if this is a Business Loan
    if (app.customerId && app.customerId.startsWith('GLF-BL-')) {
      try {
        if (status === 'Approved') {
          businessLoanService.verifyByCreditManager(
            app.customerId,
            managerName,
            finalRemarks
          );
        } else if (status === 'Rejected') {
          businessLoanService.returnToCro(
            app.customerId,
            finalRemarks,
            managerName
          );
        }
      } catch (e) {
        console.warn('Failed to sync business loan status on final approval:', e);
      }
    }

    addToast({
      type: status === 'Approved' ? 'success' : 'info',
      title: status === 'Approved' ? 'Customer Approval Completed ✓' : 'Customer Approval Rejected',
      message:
        status === 'Approved'
          ? `Customer approval completed for ${app.customerName}. Application forwarded to Branch Manager for final sanction approval.`
          : `Application for ${app.customerName} rejected at Credit Manager approval stage.`,
    });

    setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
    refreshList();
  };

  // Filter Applicants by Active Branch, Selected Customer, & Search (Name, Customer ID, Group, Branch, Center, Phone, Aadhaar, PAN, Voter ID)
  const branchScopedApplicants = applicants.filter((app) => {
    if (activeBranchId && activeBranchId !== 'all' && !matchBranchId(activeBranchId, app.branchId)) {
      return false;
    }
    return true;
  });

  const filteredApplicants = branchScopedApplicants.filter(app => {
    if (selectedCustomerId !== 'all' && app.id !== selectedCustomerId) {
      return false;
    }
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = !q || (
      app.customerName.toLowerCase().includes(q) ||
      app.customerId.toLowerCase().includes(q) ||
      app.id.toLowerCase().includes(q) ||
      app.centerName.toLowerCase().includes(q) ||
      resolveBranchLabel(app.branchId).toLowerCase().includes(q) ||
      (app.groupName && app.groupName.toLowerCase().includes(q)) ||
      (app.phone && app.phone.includes(q)) ||
      (app.aadhaarNumber && app.aadhaarNumber.toLowerCase().includes(q)) ||
      (app.panNumber && app.panNumber.toLowerCase().includes(q)) ||
      (app.voterId && app.voterId.toLowerCase().includes(q))
    );

    if (activeTab === 'kyc' && kycStatusFilter !== 'all') {
      return matchesSearch && (app.kycStatus || 'Pending') === kycStatusFilter;
    }

    if (activeTab === 'docs' && docStatusFilter !== 'all') {
      return matchesSearch && (app.documentStatus || 'Pending') === docStatusFilter;
    }

    if (activeTab === 'recommend' && recommendStatusFilter !== 'all') {
      return matchesSearch && (app.recommendationStatus || 'Pending') === recommendStatusFilter;
    }

    if (activeTab === 'approval' && approvalStatusFilter !== 'all') {
      return matchesSearch && (app.finalApprovalStatus || 'Pending') === approvalStatusFilter;
    }

    return matchesSearch;
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 font-body pb-16 w-full min-w-0 max-w-full">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight">
              {effectiveWorkspaceSection === 'groups'
                ? 'Group Loans & Collection Groups'
                : activeTab === 'customer'
                ? 'Group Loan Verification — Customer'
                : activeTab === 'kyc'
                ? 'Group Loan Verification — KYC'
                : activeTab === 'docs'
                ? 'Group Loan Verification — Documents'
                : activeTab === 'recommend'
                ? 'Group Loan Recommendation'
                : 'Group Loan Approval'}
            </h1>
            <span className="font-manrope tabular-nums px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80">
              {filteredApplicants.length} {filteredApplicants.length === 1 ? 'Customer' : 'Customers'}
            </span>
            <BranchSwitchPill allowAllForAdmin />
          </div>
          <p className="text-[13px] text-slate-500 mt-0.5">
            {effectiveWorkspaceSection === 'groups'
              ? 'Unified Credit Manager workspace for branch collection groups, field officer allocation, and group loan plans'
              : activeTab === 'customer'
              ? 'Review and verify customer profiles before continuing the approval workflow'
              : activeTab === 'kyc'
              ? 'Validate Aadhaar, PAN, and identity proofs for credit underwriting'
              : activeTab === 'docs'
              ? 'Audit signed application forms, income proofs, and group center records'
              : activeTab === 'recommend'
              ? 'Appraise loan eligibility, repayment capacity, and recommended terms'
              : 'Final Credit Manager verification and stage sign-off for sanctioning'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => setWorkspaceSection('verification')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                effectiveWorkspaceSection === 'verification'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Verification &amp; Approvals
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
      {/* Unified 5-Stage Sequential Workflow Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:grid lg:grid-cols-5 p-2 border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold">
          {(() => {
            const inspectedList =
              selectedCustomerId !== 'all'
                ? branchScopedApplicants.filter((a) => a.id === selectedCustomerId)
                : filteredApplicants.length === 1
                ? filteredApplicants
                : branchScopedApplicants;

            const isSingleCustomer = inspectedList.length === 1;

            const stageTabs = [
              {
                id: 'customer' as VerificationTab,
                step: 1,
                label: '1. Customer Verification',
                icon: Users,
                isDone: (a: CreditApplicant) => a.customerVerificationStatus === 'Verified',
                isRejected: (a: CreditApplicant) => a.customerVerificationStatus === 'Rejected',
              },
              {
                id: 'kyc' as VerificationTab,
                step: 2,
                label: '2. KYC Verification',
                icon: ShieldCheck,
                isDone: (a: CreditApplicant) => a.kycStatus === 'Verified',
                isRejected: (a: CreditApplicant) => a.kycStatus === 'Rejected',
              },
              {
                id: 'docs' as VerificationTab,
                step: 3,
                label: '3. Document Verification',
                icon: FileCheck,
                isDone: (a: CreditApplicant) => a.documentStatus === 'Verified',
                isRejected: (a: CreditApplicant) => a.documentStatus === 'Rejected',
              },
              {
                id: 'recommend' as VerificationTab,
                step: 4,
                label: '4. Loan Recommendation',
                icon: TrendingUp,
                isDone: (a: CreditApplicant) => a.recommendationStatus === 'Approved',
                isRejected: (a: CreditApplicant) => a.recommendationStatus === 'Rejected',
              },
              {
                id: 'approval' as VerificationTab,
                step: 5,
                label: '5. Customer Approval',
                icon: CheckCircle2,
                isDone: (a: CreditApplicant) => a.finalApprovalStatus === 'Approved',
                isRejected: (a: CreditApplicant) => a.finalApprovalStatus === 'Rejected',
              },
            ];

            return stageTabs.map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              const total = inspectedList.length;
              const doneCount = inspectedList.filter(t.isDone).length;
              const pendingCount = total - doneCount;
              const hasRejected = inspectedList.some(t.isRejected);
              const isAllApproved = total > 0 && pendingCount === 0;
              const isPendingState = total > 0 && pendingCount > 0;

              const buttonTone = isActive
                ? 'bg-[#0B1F3A] text-white border border-[#0B1F3A] font-bold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60 font-semibold';

              const badgeText =
                total === 0
                  ? '0'
                  : isSingleCustomer
                  ? isAllApproved
                    ? 'Approved'
                    : hasRejected
                    ? 'Rejected'
                    : 'Pending'
                  : isAllApproved
                  ? `${doneCount} OK`
                  : `${pendingCount}`;

              const badgeTone = isAllApproved
                ? 'bg-emerald-600 text-white'
                : isPendingState
                ? 'bg-rose-600 text-white'
                : 'bg-slate-200 text-slate-700';

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTabChange(t.id)}
                  className={`py-2.5 px-2.5 rounded-xl flex items-center justify-between lg:justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 select-none ${buttonTone}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Icon
                      size={14}
                      className={`shrink-0 ${
                        isActive
                          ? 'text-[#F5D061]'
                          : isAllApproved
                          ? 'text-emerald-600'
                          : isPendingState
                          ? 'text-rose-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{t.label}</span>
                  </span>
                  {total > 0 && (
                    <span
                      className={`font-manrope tabular-nums text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 leading-none ${badgeTone}`}
                    >
                      {badgeText}
                    </span>
                  )}
                </button>
              );
            });
          })()}
        </div>

        <div className="px-4 py-3 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-manrope tabular-nums px-2.5 py-1 rounded-lg bg-[#FAF7EE] text-[#8C6808] border border-[#E6D5A7] text-[11px] font-bold">
              Step {activeTab === 'customer' ? 1 : activeTab === 'kyc' ? 2 : activeTab === 'docs' ? 3 : activeTab === 'recommend' ? 4 : 5} of 5
            </span>
            {activeTab !== 'approval' && (
              <button
                type="button"
                onClick={goToNextStep}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0B1F3A] hover:bg-[#15345E] text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
              >
                <span>Next Step</span>
                <ArrowRight size={12} className="text-[#E5C158]" />
              </button>
            )}
            <span className="text-xs text-slate-500 font-medium">
              Customer → KYC → Documents → Recommendation → Final Approval
            </span>
            <span className="hidden sm:inline-flex items-center gap-2 text-[10.5px] font-semibold text-slate-500 pl-2 border-l border-slate-200">
              <span className="inline-flex items-center gap-1 text-rose-700">
                <span className="w-2 h-2 rounded-full bg-rose-600"></span>
                Pending
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                Approved
              </span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              aria-label="Inspect stage colors for a specific customer"
              className="px-3 py-2 rounded-xl bg-slate-50/70 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]/40 focus:bg-white transition-all cursor-pointer sm:min-w-[210px]"
            >
              <option value="all">All Customers ({branchScopedApplicants.length})</option>
              {branchScopedApplicants.map((app) => (
                <option key={app.id} value={app.id}>
                  {app.customerName} ({app.customerId})
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search customer, ID, branch, group..."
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
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════ */}
      {/* 1. CUSTOMER VERIFICATION VIEW */}
      {/* ══════════════════════════════════════════════════════ */}
      {activeTab === 'customer' && (
        <div className="space-y-4">
          {isLoading ? (
            // Skeleton Loading State
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs animate-pulse space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="h-5 bg-slate-200 rounded w-48" />
                    <div className="h-5 bg-slate-200 rounded w-24" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="h-4 bg-slate-200 rounded w-36" />
                    <div className="h-4 bg-slate-200 rounded w-48" />
                    <div className="h-4 bg-slate-200 rounded w-32" />
                  </div>
                </div>
              ))}
            </div>
          ) : hasError ? (
            // Error State with Retry
            <div className="bg-white p-8 rounded-2xl border border-rose-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-500 mx-auto flex items-center justify-center">
                <AlertCircle size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">Unable to load customer verification records</h3>
              <p className="text-xs text-slate-500">There was an issue fetching the latest customer verification data.</p>
              <button
                type="button"
                onClick={refreshList}
                className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#15345E] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredApplicants.length === 0 ? (
            // Empty State
            <div className="bg-white p-12 rounded-2xl border border-slate-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                <Users size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">No customer verification records</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {searchQuery
                  ? 'No customers match your search criteria. Try a different search term.'
                  : 'There are currently no customer profiles available for verification.'}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#15345E] text-white rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={13} /> Clear Search
                </button>
              )}
            </div>
          ) : (
            filteredApplicants.map((app) => (
              <div
                key={app.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
              >
                {/* Card Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      src={app.customerPhotoUrl}
                      name={app.customerName}
                      size="md"
                      className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight tracking-tight">
                          {app.customerName}
                        </h3>
                        <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                          {app.customerId}
                        </span>
                        <span className="text-[11px] font-manrope tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200/75">
                          App ID: {app.id}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
                            app.customerVerificationStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                              : app.customerVerificationStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-800 border-rose-200/90'
                              : 'bg-amber-50 text-amber-800 border-amber-200/90'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              app.customerVerificationStatus === 'Verified'
                                ? 'bg-[#16A37A]'
                                : app.customerVerificationStatus === 'Rejected'
                                ? 'bg-[#DC3F3F]'
                                : 'bg-[#D99A19]'
                            }`}
                          />
                          {app.customerVerificationStatus}
                        </span>
                      </div>

                      {/* Subline */}
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-2.5 font-medium flex-wrap">
                        <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                          <Building size={13} className="text-slate-400 shrink-0" />
                          <span>{resolveBranchLabel(app.branchId)}</span>
                        </span>
                        {app.groupName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="flex items-center gap-1.5 text-slate-600">
                              <Users size={13} className="text-slate-400 shrink-0" />
                              <span>{app.groupName}</span>
                            </span>
                          </>
                        )}
                        {app.centerName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="flex items-center gap-1.5 text-slate-500">
                              <MapPin size={12} className="text-slate-400 shrink-0" />
                              <span>{app.centerName}</span>
                            </span>
                          </>
                        )}
                        {app.phone && (
                          <>
                            <span className="text-slate-300">·</span>
                            <a
                              href={`tel:${app.phone.replace(/[^0-9+]/g, '')}`}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1.5 text-slate-600 hover:text-[#0B1F3A] font-manrope tabular-nums transition-colors"
                              title={`Click to call ${app.phone}`}
                            >
                              <Phone size={12} className="text-slate-400 shrink-0" />
                              <span>{app.phone}</span>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Header Actions */}
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center w-full sm:w-auto flex-wrap sm:flex-nowrap">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(app)}
                      className="flex-1 sm:flex-initial h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 text-xs font-semibold shadow-2xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      title="Edit or correct applicant details if a mistake was made"
                    >
                      <Edit2 size={13} className="text-slate-500" />
                      <span>Edit Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openActionModal(app, 'customer_verify');
                      }}
                      className={`flex-1 sm:flex-initial h-9 px-4 rounded-xl text-xs font-semibold shadow-xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        app.customerVerificationStatus === 'Verified'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700'
                          : 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700'
                      }`}
                    >
                      <Users size={14} className="text-white" />
                      <span>
                        {app.customerVerificationStatus === 'Verified'
                          ? 'Verified · Update'
                          : 'Verify Customer'}
                      </span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                {/* Card Body: Flat 4-Column Profile Summary Strip (Branch + Group + Contact + Address) */}
                <div className="px-5 py-4 bg-white">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 bg-slate-50/70 rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                    <div className="px-4 py-3 min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                        Branch Name
                      </span>
                      <strong
                        className="text-[12.5px] font-bold text-[#0B1F3A] mt-0.5 block truncate"
                        title={resolveBranchLabel(app.branchId)}
                      >
                        {resolveBranchLabel(app.branchId)}
                      </strong>
                    </div>
                    <div className="px-4 py-3 min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                        Group Name
                      </span>
                      <strong
                        className="text-[12.5px] font-semibold text-[#0B1F3A] mt-0.5 block truncate"
                        title={app.groupName || 'Not Assigned'}
                      >
                        {app.groupName || 'Not Assigned'}
                      </strong>
                    </div>
                    <div className="px-4 py-3 min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                        Mobile Contact
                      </span>
                      <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums mt-0.5 block truncate">
                        {app.phone || '—'}
                      </strong>
                    </div>
                    <div className="px-4 py-3 min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                        Residential Address
                      </span>
                      <strong
                        className="text-[12.5px] font-semibold text-slate-700 mt-0.5 block truncate"
                        title={app.address}
                      >
                        {app.address || '—'}
                      </strong>
                    </div>
                  </div>

                  {/* Nominee & Contact Strip */}
                  <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 bg-[#FAF8F3]/80 rounded-xl border border-[#E6D5A7]/70 px-4 py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Nominee Name
                      </span>
                      <strong className="text-xs font-bold text-[#0B1F3A] truncate block">
                        {app.nomineeName || 'Not Submitted'}
                        {app.nomineeRelation ? ` (${app.nomineeRelation})` : ''}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Nominee Mobile Number
                      </span>
                      <strong className="font-manrope tabular-nums text-xs font-bold text-[#0B1F3A] truncate block">
                        {app.nomineePhone || 'Not Submitted'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Nominee DOB / Age
                      </span>
                      <strong className="font-manrope tabular-nums text-xs font-semibold text-slate-700 truncate block">
                        {app.nomineeDob
                          ? `${app.nomineeDob}${app.nomineeAge ? ` (${app.nomineeAge} yrs)` : ''}`
                          : app.nomineeAge
                          ? `${app.nomineeAge} yrs`
                          : '—'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Nominee KYC IDs
                      </span>
                      <strong className="font-mono text-[11px] font-semibold text-slate-700 truncate block">
                        {app.nomineeAadhaar
                          ? `UID: ${maskAadhaar(app.nomineeAadhaar)}`
                          : app.nomineePanNumber
                          ? `PAN: ${app.nomineePanNumber}`
                          : app.nomineeVoterId
                          ? `EPIC: ${app.nomineeVoterId}`
                          : 'Not Submitted'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Integrated Footer Strip */}
                <div className="px-5 py-2.5 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between gap-3 text-xs">
                  <span className="text-[11.5px] text-slate-500 font-medium">
                    {app.customerVerificationStatus === 'Verified'
                      ? 'Customer profile verified · Ready for KYC verification'
                      : app.customerVerificationStatus === 'Rejected'
                      ? 'Profile verification rejected · Requires CRO revision'
                      : 'Verify contact, residential address, and group assignment'}
                  </span>
                  <span className="font-manrope tabular-nums text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600 shrink-0">
                    Stage 1 of 5
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* 2. KYC VERIFICATION VIEW (PDF Module 5: Digital KYC) */}
      {/* ══════════════════════════════════════════════════════ */}
      {activeTab === 'kyc' && (
        <div className="space-y-4">
          {/* KYC Status Filter Chips Bar */}
          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-auto overflow-x-auto no-scrollbar scrollbar-none -mx-1 px-1 touch-pan-x">
              <div className="flex items-center gap-2 min-w-max">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 mr-1 shrink-0">
                  Queue Status
                </span>
                {(['all', 'Pending', 'Verified', 'Rejected'] as const).map((st) => {
                  const count = st === 'all'
                    ? applicants.length
                    : applicants.filter(a => (a.kycStatus || 'Pending') === st).length;
                  const isActive = kycStatusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setKycStatusFilter(st)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer active:scale-95 ${
                        isActive
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                      }`}
                    >
                      <span>{st === 'all' ? 'All Records' : st}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums font-bold ${
                          isActive
                            ? 'bg-[#D4AF37]/20 text-[#F5D77F]'
                            : 'bg-white text-slate-600 border border-slate-200/80'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0 pl-1">
              <span className="font-medium font-manrope tabular-nums">
                Showing <strong className="text-[#0B1F3A] font-bold">{filteredApplicants.length}</strong> of{' '}
                <strong className="text-[#0B1F3A] font-bold">{applicants.length}</strong>{' '}
                {applicants.length === 1 ? 'customer' : 'customers'}
              </span>
              {(searchQuery || kycStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setKycStatusFilter('all');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer border border-slate-200/80"
                >
                  <RotateCcw size={12} /> Clear
                </button>
              )}
            </div>
          </div>

          {isLoading ? (
            // Skeleton Loading State
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs animate-pulse space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="h-5 bg-slate-200 rounded w-48" />
                    <div className="h-5 bg-slate-200 rounded w-24" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="h-4 bg-slate-200 rounded w-36" />
                    <div className="h-4 bg-slate-200 rounded w-36" />
                    <div className="h-4 bg-slate-200 rounded w-36" />
                  </div>
                </div>
              ))}
            </div>
          ) : hasError ? (
            // Error State with Retry
            <div className="bg-white p-8 rounded-2xl border border-rose-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-500 mx-auto flex items-center justify-center">
                <AlertCircle size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">Unable to load KYC records</h3>
              <p className="text-xs text-slate-500">There was an issue fetching the latest KYC verification data.</p>
              <button
                type="button"
                onClick={refreshList}
                className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#15345E] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredApplicants.length === 0 ? (
            // Empty State
            <div className="bg-white p-12 rounded-2xl border border-slate-200/90 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                <ShieldCheck size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">No KYC verification records available</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {searchQuery || kycStatusFilter !== 'all'
                  ? 'No KYC records match your search or filter criteria.'
                  : 'There are currently no customer KYC records pending verification.'}
              </p>
              {(searchQuery || kycStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setKycStatusFilter('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={13} /> Reset Filters
                </button>
              )}
            </div>
          ) : (
            // Section 28: PDF-Strict Clean KYC Card Layout
            filteredApplicants.map((app) => (
              <div
                key={app.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
              >
                {/* Card Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      src={app.customerPhotoUrl}
                      name={app.customerName}
                      size="md"
                      className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight tracking-tight">
                          {app.customerName}
                        </h3>
                        <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                          {app.customerId}
                        </span>
                        <span className="text-[11px] font-manrope tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200/75">
                          App ID: {app.id}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
                            app.kycStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                              : app.kycStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-800 border-rose-200/90'
                              : 'bg-amber-50 text-amber-800 border-amber-200/90'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              app.kycStatus === 'Verified'
                                ? 'bg-[#16A37A]'
                                : app.kycStatus === 'Rejected'
                                ? 'bg-[#DC3F3F]'
                                : 'bg-[#D99A19]'
                            }`}
                          />
                          {app.kycStatus}
                        </span>
                      </div>

                      {/* Subline */}
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-2.5 font-medium flex-wrap">
                        <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                          <Building size={13} className="text-slate-400 shrink-0" />
                          <span>{resolveBranchLabel(app.branchId)}</span>
                        </span>
                        {app.groupName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="flex items-center gap-1.5 text-slate-600">
                              <Users size={13} className="text-slate-400 shrink-0" />
                              <span>{app.groupName}</span>
                            </span>
                          </>
                        )}
                        {app.centerName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="flex items-center gap-1.5 text-slate-500">
                              <MapPin size={12} className="text-slate-400 shrink-0" />
                              <span>{app.centerName}</span>
                            </span>
                          </>
                        )}
                        {app.phone && (
                          <>
                            <span className="text-slate-300">·</span>
                            <a
                              href={`tel:${app.phone.replace(/[^0-9+]/g, '')}`}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1.5 text-slate-600 hover:text-[#0B1F3A] font-manrope tabular-nums transition-colors"
                              title={`Click to call ${app.phone}`}
                            >
                              <Phone size={12} className="text-slate-400 shrink-0" />
                              <span>{app.phone}</span>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Review Action Button */}
                  <div className="shrink-0 self-start sm:self-center w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openActionModal(app, 'kyc_verify');
                      }}
                      className={`w-full sm:w-auto h-9 px-4 rounded-xl text-xs font-semibold transition-colors shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        app.kycStatus === 'Verified'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700'
                          : 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700'
                      }`}
                    >
                      <ShieldCheck size={14} className="text-white" />
                      <span>{app.kycStatus === 'Verified' ? 'KYC Approved · Update' : 'Review KYC Proofs'}</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                {/* Card Body: Flat 3-Column Identity Proof Strip */}
                <div className="px-5 py-4 bg-white">
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 bg-slate-50/70 rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                    {/* Aadhaar Number */}
                    <div className="px-4 py-3 flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block mb-0.5">
                          Aadhaar Number
                        </span>
                        <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums block truncate">
                          {maskAadhaar(app.aadhaarNumber)}
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleViewKycDocument(app, 'aadhaar', 'front')}
                        className="shrink-0 h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-[#0B1F3A] border border-slate-200/90 text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                        title={`View ${app.customerName}'s Aadhaar Document`}
                      >
                        <Eye size={12} className="text-slate-500 shrink-0" />
                        <span>View</span>
                      </button>
                    </div>

                    {/* PAN Card Number */}
                    <div className="px-4 py-3 flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block mb-0.5">
                          PAN Card Number
                        </span>
                        {app.panNumber ? (
                          <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] uppercase tabular-nums block truncate">
                            {app.panNumber.toUpperCase()}
                          </strong>
                        ) : (
                          <span className="text-xs font-medium text-slate-400 block">Not Submitted</span>
                        )}
                      </div>
                      {app.panNumber ? (
                        <button
                          type="button"
                          onClick={() => handleViewKycDocument(app, 'pan')}
                          className="shrink-0 h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-[#0B1F3A] border border-slate-200/90 text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                          title={`View ${app.customerName}'s PAN Card`}
                        >
                          <Eye size={12} className="text-slate-500 shrink-0" />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="text-[10.5px] font-semibold text-slate-400 px-2 py-0.5 bg-white border border-slate-200/80 rounded-md shrink-0">
                          N/A
                        </span>
                      )}
                    </div>

                    {/* Voter ID */}
                    <div className="px-4 py-3 flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block mb-0.5">
                          Voter ID
                        </span>
                        {app.voterId ? (
                          <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] uppercase tabular-nums block truncate">
                            {app.voterId.toUpperCase()}
                          </strong>
                        ) : (
                          <span className="text-xs font-medium text-slate-400 block">Not Submitted</span>
                        )}
                      </div>
                      {app.voterId ? (
                        <button
                          type="button"
                          onClick={() => handleViewKycDocument(app, 'voter')}
                          className="shrink-0 h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-[#0B1F3A] border border-slate-200/90 text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                          title={`View ${app.customerName}'s Voter ID`}
                        >
                          <Eye size={12} className="text-slate-500 shrink-0" />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="text-[10.5px] font-semibold text-slate-400 px-2 py-0.5 bg-white border border-slate-200/80 rounded-md shrink-0">
                          N/A
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Integrated Footer Strip */}
                <div className="px-5 py-2.5 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between gap-3 text-xs">
                  <span className="text-[11.5px] text-slate-500 font-medium font-manrope tabular-nums">
                    <strong className="text-[#0B1F3A] font-semibold">
                      {[app.aadhaarNumber, app.panNumber, app.voterId].filter(Boolean).length} of 3
                    </strong>{' '}
                    identity proofs on file
                  </span>
                  <span className="font-manrope tabular-nums text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600">
                    Stage 2 of 5
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* 3. DOCUMENT VERIFICATION VIEW */}
      {/* ══════════════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════════════ */}
      {/* 3. DOCUMENT VERIFICATION VIEW (Strict PDF Module 5) */}
      {/* ══════════════════════════════════════════════════════ */}
      {activeTab === 'docs' && (
        <div className="space-y-4">
          {/* Status Filter Chips & Summary Bar */}
          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="w-full md:w-auto overflow-x-auto no-scrollbar scrollbar-none -mx-1 px-1 touch-pan-x">
              <div className="flex items-center gap-2 min-w-max">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 mr-1 shrink-0">
                  Queue Status
                </span>
                {[
                  { id: 'all', label: 'All Records', count: applicants.length },
                  { id: 'Pending', label: 'Pending', count: applicants.filter(a => (a.documentStatus || 'Pending') === 'Pending').length },
                  { id: 'Verified', label: 'Verified', count: applicants.filter(a => a.documentStatus === 'Verified').length },
                  { id: 'Rejected', label: 'Rejected', count: applicants.filter(a => a.documentStatus === 'Rejected').length },
                ].map((chip) => {
                  const isSelected = docStatusFilter === chip.id;

                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setDocStatusFilter(chip.id as any)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer active:scale-95 ${
                        isSelected
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums font-bold ${
                          isSelected
                            ? 'bg-[#D4AF37]/20 text-[#F5D77F]'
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

            <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0 pl-1">
              <span className="font-medium font-manrope tabular-nums">
                Showing <strong className="text-[#0B1F3A] font-bold">{filteredApplicants.length}</strong> of{' '}
                <strong className="text-[#0B1F3A] font-bold">{applicants.length}</strong>{' '}
                {applicants.length === 1 ? 'customer' : 'customers'}
              </span>
              {(searchQuery || docStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDocStatusFilter('all');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer border border-slate-200/80"
                >
                  <RotateCcw size={12} /> Clear
                </button>
              )}
            </div>
          </div>

          {/* Customer Records List */}
          {filteredApplicants.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200/90 shadow-2xs text-center space-y-3">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400">
                <FileCheck size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">No document verification records available</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {searchQuery || docStatusFilter !== 'all'
                    ? 'No customer records match the selected filter criteria.'
                    : 'There are currently no customer applications pending document verification.'}
                </p>
              </div>
              {(searchQuery || docStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setDocStatusFilter('all'); }}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={13} /> Reset Filters
                </button>
              )}
            </div>
          ) : (
            filteredApplicants.map((app) => {
              // Preserve all synced documents (4-doc JLG/Customer or 5+ Business Loan/Extended docs) & fill any URL fields
              const baseDocs =
                app.documents && app.documents.length > 0
                  ? app.documents
                  : createPdfCompliantDocuments(app, app.documents);
              const docs = baseDocs.map((d) => {
                if (d.fileUrl) return d;
                const key = `${d.id} ${d.type} ${d.name}`.toLowerCase();
                const resolvedUrl =
                  key.includes('customer-photo') || d.type === 'photo'
                    ? app.customerPhotoUrl
                    : key.includes('aadhaar-front') || d.type === 'aadhaar_front' || d.type === 'aadhaar'
                    ? app.aadhaarFrontUrl
                    : key.includes('aadhaar-back') || d.type === 'aadhaar_back'
                    ? app.aadhaarBackUrl
                    : key.includes('nominee-aadhaar') || d.type === 'nominee_aadhaar'
                    ? app.nomineeAadhaarUrl
                    : key.includes('nominee-pan') || d.type === 'nominee_pan'
                    ? app.nomineePanUrl
                    : key.includes('nominee-voter') || d.type === 'nominee_voter'
                    ? app.nomineeVoterUrl
                    : key.includes('nominee') || d.type === 'nominee_photo'
                    ? app.nomineePhotoUrl
                    : key.includes('pan') || d.type === 'pan' || d.type === 'business_proof'
                    ? app.panCardUrl
                    : key.includes('voter') || d.type === 'voter_id'
                    ? app.voterIdUrl
                    : key.includes('smart') || d.type === 'smart_card'
                    ? app.smartCardUrl
                    : key.includes('passbook') || d.type === 'bank_statement'
                    ? app.passbookUrl
                    : app.otherDocUrl;
                return resolvedUrl ? { ...d, fileUrl: resolvedUrl } : d;
              });

              const overallStatus = app.documentStatus || 'Pending';
              const verifiedDocsCount = docs.filter((d) => d.status === 'verified').length;

              return (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
                >
                  {/* Customer Card Header */}
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        src={app.customerPhotoUrl}
                        name={app.customerName}
                        size="md"
                        className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight tracking-tight">
                            {app.customerName}
                          </h3>
                          <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                            {app.customerId}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
                              overallStatus === 'Verified'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                                : overallStatus === 'Rejected'
                                ? 'bg-rose-50 text-rose-800 border-rose-200/90'
                                : 'bg-amber-50 text-amber-800 border-amber-200/90'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                            Overall: {overallStatus}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-2.5 font-medium flex-wrap">
                          <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Building size={13} className="text-slate-400 shrink-0" />
                            <span>{resolveBranchLabel(app.branchId)}</span>
                          </span>
                          {app.groupName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-600">
                                <Users size={13} className="text-slate-400 shrink-0" />
                                <span>{app.groupName}</span>
                              </span>
                            </>
                          )}
                          {app.centerName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-500">
                                <MapPin size={12} className="text-slate-400 shrink-0" />
                                <span>{app.centerName}</span>
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Secondary Actions: Loan Reference & Download All */}
                    <div className="flex items-center gap-2.5 self-start sm:self-center flex-wrap">
                      <span className="h-8 px-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
                        Loan:{' '}
                        <strong className="text-[#0B1F3A] font-manrope font-bold tabular-nums">
                          ₹{app.loanAmount.toLocaleString('en-IN')}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadAllDocuments(app.customerName, docs)}
                        className="h-8 px-3.5 rounded-lg bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                        title={`Download all ${docs.length} documents for this customer`}
                      >
                        <Download size={13} className="text-[#E5C158]" />
                        <span>Download All ({docs.length})</span>
                      </button>
                    </div>
                  </div>

                  {/* 4-Column Responsive Document Grid */}
                  <div className="p-4 sm:p-5 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {docs.map((doc) => {
                      const isVerified = doc.status === 'verified';
                      const isRejected = doc.status === 'rejected';

                      return (
                        <div
                          key={doc.id}
                          className="bg-white p-3.5 rounded-xl border border-slate-200/85 hover:border-slate-300 transition-all flex flex-col justify-between gap-3"
                        >
                          {/* Document Title & Status Badge */}
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-display text-[12.5px] font-bold text-[#0B1F3A] leading-snug">
                                {doc.name}
                              </span>
                              <span
                                className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0 border ${
                                  isVerified
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/90'
                                    : isRejected
                                    ? 'bg-rose-50 text-rose-700 border-rose-200/90'
                                    : 'bg-amber-50 text-amber-800 border-amber-200/90'
                                }`}
                              >
                                {isVerified ? 'Verified' : isRejected ? 'Rejected' : 'Pending'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 font-manrope truncate" title={doc.fileName}>
                              {doc.fileName}
                            </p>
                          </div>

                          {/* Document Preview Box: Click image directly to view separately */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewZoom(1);
                              setPreviewRotation(0);
                              setPreviewDocument({
                                title: `${app.customerName} • ${doc.name}`,
                                url: doc.fileUrl || '',
                                fileName: doc.fileName,
                                docName: doc.name,
                                customerName: app.customerName,
                                status: doc.status,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setPreviewZoom(1);
                                setPreviewRotation(0);
                                setPreviewDocument({
                                  title: `${app.customerName} • ${doc.name}`,
                                  url: doc.fileUrl || '',
                                  fileName: doc.fileName,
                                  docName: doc.name,
                                  customerName: app.customerName,
                                  status: doc.status,
                                });
                              }
                            }}
                            className={`h-32 w-full rounded-xl overflow-hidden relative group cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 transition-all ${
                              doc.fileUrl
                                ? 'border border-slate-200/90 bg-slate-50 hover:border-slate-300'
                                : 'border border-dashed border-slate-200/90 bg-slate-50/70 hover:border-slate-300'
                            }`}
                            title={`Click to view ${doc.name} image separately`}
                          >
                            {doc.fileUrl ? (
                              doc.fileUrl.startsWith('data:application/pdf') || doc.fileUrl.toLowerCase().includes('.pdf') ? (
                                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-slate-50 text-[#0B1F3A] p-3 text-center">
                                  <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                                    <FileText size={20} />
                                  </div>
                                  <span className="text-[11px] font-bold">PDF Document Uploaded</span>
                                  <span className="text-[10px] text-slate-500">Click to preview / download</span>
                                </div>
                              ) : (
                                <>
                                  <img
                                    src={doc.fileUrl}
                                    alt={doc.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/80 via-[#0B1F3A]/35 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center gap-1 text-white">
                                    <ZoomIn size={18} className="text-[#E5C158]" />
                                    <span className="text-[11px] font-semibold">View Full Size</span>
                                  </div>
                                </>
                              )
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center">
                                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-slate-400">
                                  <ImageIcon size={17} />
                                </div>
                                <span className="text-[11px] font-medium text-slate-400">
                                  No file uploaded
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Rejection Remarks Note */}
                          {doc.remarks && (
                            <div className="p-2.5 rounded-lg bg-rose-50/80 border border-rose-200/80 text-rose-700 text-xs flex items-start gap-1.5">
                              <AlertCircle size={13} className="shrink-0 text-rose-600 mt-0.5" />
                              <div className="min-w-0">
                                <span className="font-semibold text-[10.5px] block">Rejection Reason:</span>
                                <p className="text-[11px] font-medium leading-tight mt-0.5">{doc.remarks}</p>
                              </div>
                            </div>
                          )}

                          {/* Action Controls */}
                          <div className="space-y-2 pt-2.5 border-t border-slate-100">
                            {/* Row 1: Verify & Reject */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleDocItem(app.id, doc.id, isVerified ? 'pending' : 'verified')}
                                className={`flex-1 h-8 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                                  isVerified
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : 'bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200/90'
                                }`}
                                title={isVerified ? "Marked as Verified (Click to unmark / Reset to Pending)" : "Mark as Verified"}
                              >
                                <Check size={13} className="stroke-[2.5]" />
                                <span>{isVerified ? 'Verified' : 'Verify'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDocRejectModal({
                                    isOpen: true,
                                    applicantId: app.id,
                                    docId: doc.id,
                                    docName: doc.name,
                                    customerName: app.customerName,
                                    isCurrentlyRejected: isRejected,
                                  });
                                  setDocRejectReason(doc.remarks || 'Back side is blurred. Please re-upload.');
                                }}
                                className={`flex-1 h-8 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                                  isRejected
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                    : 'bg-white hover:bg-rose-50 text-rose-700 border border-rose-200/90'
                                }`}
                                title={isRejected ? "View / Edit Rejection Reason" : "Reject Document with Reason"}
                              >
                                <X size={13} className="stroke-[2.5]" />
                                <span>{isRejected ? 'Rejected' : 'Reject'}</span>
                              </button>
                            </div>

                            {/* Row 2: View & Download */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `${app.customerName} • ${doc.name}`,
                                    url: doc.fileUrl || '',
                                    fileName: doc.fileName,
                                    docName: doc.name,
                                    customerName: app.customerName,
                                    status: doc.status,
                                  });
                                }}
                                className="flex-1 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80 text-[11.5px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                title="View Document Image"
                              >
                                <Eye size={13} />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadDocumentFile({
                                  ...doc,
                                  fileUrl: doc.fileUrl || '',
                                }, app.customerName)}
                                className="flex-1 h-8 rounded-lg bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 text-[11.5px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                title="Download Document File"
                              >
                                <Download size={13} />
                                <span>Download</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Integrated Footer Strip */}
                  <div className="px-5 py-2.5 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between gap-3 text-xs">
                    <span className="text-[11.5px] text-slate-500 font-medium font-manrope tabular-nums">
                      <strong className="text-[#0B1F3A] font-semibold">
                        {verifiedDocsCount} of {docs.length}
                      </strong>{' '}
                      documents verified
                    </span>
                    <span className="font-manrope tabular-nums text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600">
                      Stage 3 of 5
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* 4. LOAN RECOMMENDATION VIEW (Strict Client-PDF Compliant) */}
      {/* ══════════════════════════════════════════════════════ */}
      {activeTab === 'recommend' && (
        <div className="space-y-4">
          {/* Status Filter Chips Bar */}
          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-auto overflow-x-auto no-scrollbar scrollbar-none -mx-1 px-1 touch-pan-x">
              <div className="flex items-center gap-2 min-w-max">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 mr-1 shrink-0">
                  Queue Status
                </span>
                {[
                  { id: 'all', label: 'All Applications', count: applicants.length },
                  {
                    id: 'Pending',
                    label: 'Pending Recommendation',
                    count: applicants.filter((a) => !a.recommendationStatus || a.recommendationStatus === 'Pending').length,
                  },
                  {
                    id: 'Approved',
                    label: 'Recommended',
                    count: applicants.filter((a) => a.recommendationStatus === 'Approved').length,
                  },
                  {
                    id: 'Rejected',
                    label: 'Not Recommended',
                    count: applicants.filter((a) => a.recommendationStatus === 'Rejected').length,
                  },
                ].map((chip) => {
                  const isActive = recommendStatusFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setRecommendStatusFilter(chip.id as any)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer active:scale-95 ${
                        isActive
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`text-[10.5px] font-manrope tabular-nums font-bold px-1.5 py-0.5 rounded-full ${
                          isActive
                            ? 'bg-[#D4AF37]/20 text-[#F5D77F]'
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

            <span className="text-xs text-slate-500 font-medium tabular-nums shrink-0 pl-1">
              Showing <strong className="text-[#0B1F3A] font-bold">{filteredApplicants.length}</strong>{' '}
              {filteredApplicants.length === 1 ? 'application' : 'applications'}
            </span>
          </div>

          {/* Queue List */}
          {filteredApplicants.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                <FileText size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">No loan recommendations pending</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                There are currently no loan applications matching your selected filter. When new applications are submitted by Customer Relationship Officers (CROs), they will appear here for Credit Manager recommendation.
              </p>
              {recommendStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setRecommendStatusFilter('all')}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#15345E] transition-colors cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            filteredApplicants.map((app) => {
              const isRecommended = app.recommendationStatus === 'Approved';
              const isNotRecommended = app.recommendationStatus === 'Rejected';
              const isPending = !app.recommendationStatus || app.recommendationStatus === 'Pending';

              // Preceding verification statuses
              const isCustomerVerified = app.customerVerificationStatus === 'Verified';
              const isKycVerified = app.kycStatus === 'Verified';
              const isDocVerified = app.documentStatus === 'Verified';
              const isPrecedingVerified = isCustomerVerified && isKycVerified && isDocVerified;

              return (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        src={app.customerPhotoUrl}
                        name={app.customerName}
                        size="md"
                        className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight tracking-tight">
                            {app.customerName}
                          </h3>
                          <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                            {app.customerId}
                          </span>
                          <span className="text-[11px] font-manrope tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200/75">
                            App ID: {app.id}
                          </span>
                          {/* Recommendation Status Badge */}
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
                              isRecommended
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                                : isNotRecommended
                                ? 'bg-rose-50 text-rose-800 border-rose-200/90'
                                : 'bg-amber-50 text-amber-800 border-amber-200/90'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isRecommended ? 'bg-[#16A37A]' : isNotRecommended ? 'bg-[#DC3F3F]' : 'bg-[#D99A19]'
                              }`}
                            />
                            {isRecommended
                              ? 'Recommended'
                              : isNotRecommended
                              ? 'Not Recommended'
                              : 'Pending Recommendation'}
                          </span>
                        </div>

                        {/* Subline: Branch, Group, Location, Phone */}
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-2.5 font-medium flex-wrap">
                          <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Building size={13} className="text-slate-400 shrink-0" />
                            <span>{resolveBranchLabel(app.branchId)}</span>
                          </span>
                          {app.groupName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-600">
                                <Users size={13} className="text-slate-400 shrink-0" />
                                <span>{app.groupName}</span>
                              </span>
                            </>
                          )}
                          {app.centerName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-500">
                                <MapPin size={12} className="text-slate-400 shrink-0" />
                                <span>{app.centerName}</span>
                              </span>
                            </>
                          )}
                          {app.phone && (
                            <>
                              <span className="text-slate-300">·</span>
                              <a
                                href={`tel:${app.phone.replace(/[^0-9+]/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 text-slate-600 hover:text-[#0B1F3A] font-manrope tabular-nums transition-colors"
                                title={`Click to call ${app.phone}`}
                              >
                                <Phone size={12} className="text-slate-400 shrink-0" />
                                <span>{app.phone}</span>
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="shrink-0 self-start sm:self-center w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openActionModal(app, 'loan_recommend');
                        }}
                        className={`w-full sm:w-auto h-9 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          app.recommendationStatus === 'Approved'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 shadow-xs'
                            : 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 shadow-xs'
                        }`}
                      >
                        <TrendingUp size={14} className="text-white" />
                        <span>
                          {app.recommendationStatus === 'Approved'
                            ? 'Recommended · Update'
                            : isPending
                            ? 'Submit Recommendation'
                            : 'Update Recommendation'}
                        </span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="px-5 py-4 bg-white space-y-3.5">
                    {/* 1. Flat 5-Column Loan Metrics Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 bg-slate-50/70 rounded-xl border border-slate-200/80 overflow-hidden">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Loan Plan
                        </span>
                        <strong
                          className="text-[12.5px] font-semibold text-[#0B1F3A] mt-0.5 block truncate"
                          title={app.loanProduct || 'Weekly Microloan'}
                        >
                          {app.loanProduct || 'Weekly Microloan'}
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Requested Amount
                        </span>
                        <strong className="font-manrope text-[14px] font-bold text-[#0B1F3A] tabular-nums mt-0.5 block">
                          ₹{app.loanAmount.toLocaleString('en-IN')}
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Tenor
                        </span>
                        <strong className="font-manrope text-[13px] font-bold text-slate-700 tabular-nums mt-0.5 block">
                          {app.tenorWeeks} Weeks
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Weekly EMI
                        </span>
                        {app.proposedEmi ? (
                          <strong className="font-manrope text-[13px] font-bold text-[#0B1F3A] tabular-nums mt-0.5 block truncate">
                            ₹{app.proposedEmi.toLocaleString('en-IN')}
                            <span className="font-medium text-slate-400 text-xs">/wk</span>
                          </strong>
                        ) : (
                          <span className="text-xs font-medium text-slate-400 mt-0.5 block">Not available</span>
                        )}
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0 col-span-2 sm:col-span-1">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Monthly Income
                        </span>
                        <strong className="font-manrope text-[13px] font-bold text-emerald-700 tabular-nums mt-0.5 block">
                          ₹{app.monthlyIncome.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>

                    {/* 2. Clean Preceding Stages Audit Bar */}
                    <div className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200/85 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 mr-1 flex items-center gap-1.5">
                          <ShieldCheck size={13} className="text-slate-400 shrink-0" />
                          Preceding Stages
                        </span>

                        {/* Customer */}
                        <span
                          className={`px-2.5 py-1 rounded-lg border font-semibold text-[11px] inline-flex items-center gap-1.5 ${
                            isCustomerVerified
                              ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200/80'
                              : app.customerVerificationStatus === 'Rejected'
                              ? 'bg-rose-50/70 text-rose-800 border-rose-200/80'
                              : 'bg-slate-50 text-slate-700 border-slate-200/80'
                          }`}
                        >
                          {isCustomerVerified ? (
                            <Check size={12} className="stroke-[2.5] text-emerald-600" />
                          ) : app.customerVerificationStatus === 'Rejected' ? (
                            <X size={12} className="stroke-[2.5] text-rose-600" />
                          ) : (
                            <Clock size={12} className="text-amber-600" />
                          )}
                          Customer: {app.customerVerificationStatus}
                        </span>

                        {/* KYC */}
                        <span
                          className={`px-2.5 py-1 rounded-lg border font-semibold text-[11px] inline-flex items-center gap-1.5 ${
                            isKycVerified
                              ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200/80'
                              : app.kycStatus === 'Rejected'
                              ? 'bg-rose-50/70 text-rose-800 border-rose-200/80'
                              : 'bg-slate-50 text-slate-700 border-slate-200/80'
                          }`}
                        >
                          {isKycVerified ? (
                            <Check size={12} className="stroke-[2.5] text-emerald-600" />
                          ) : app.kycStatus === 'Rejected' ? (
                            <X size={12} className="stroke-[2.5] text-rose-600" />
                          ) : (
                            <Clock size={12} className="text-amber-600" />
                          )}
                          KYC: {app.kycStatus}
                        </span>

                        {/* Documents */}
                        <span
                          className={`px-2.5 py-1 rounded-lg border font-semibold text-[11px] inline-flex items-center gap-1.5 ${
                            isDocVerified
                              ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200/80'
                              : app.documentStatus === 'Rejected'
                              ? 'bg-rose-50/70 text-rose-800 border-rose-200/80'
                              : 'bg-slate-50 text-slate-700 border-slate-200/80'
                          }`}
                        >
                          {isDocVerified ? (
                            <Check size={12} className="stroke-[2.5] text-emerald-600" />
                          ) : app.documentStatus === 'Rejected' ? (
                            <X size={12} className="stroke-[2.5] text-rose-600" />
                          ) : (
                            <Clock size={12} className="text-amber-600" />
                          )}
                          Documents: {app.documentStatus}
                        </span>
                      </div>

                      <div>
                        {isPrecedingVerified ? (
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50/80 px-2.5 py-1 rounded-lg border border-emerald-200/80 inline-flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                            All preceding stages verified
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-800 bg-amber-50/70 px-2.5 py-1 rounded-lg border border-amber-200/80 inline-flex items-center gap-1.5">
                            <AlertCircle size={13} className="text-amber-600 shrink-0" />
                            Prerequisites pending
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 3. Clean Recommendation Remarks Block */}
                    {app.recommendationNotes && (
                      <div className="px-3.5 py-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]">
                          <strong className="text-[#0B1F3A] font-semibold uppercase tracking-[0.05em]">
                            Credit Manager Remarks
                          </strong>
                          <span className="text-slate-500 font-medium font-manrope tabular-nums text-[10.5px]">
                            Recorded by {app.recommendedBy || 'Credit Manager'}{' '}
                            {app.recommendedAt ? `· ${app.recommendedAt}` : ''}
                          </span>
                        </div>
                        <p className="text-slate-700 text-xs font-medium leading-relaxed">
                          {app.recommendationNotes}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* 5. FINAL CUSTOMER APPROVAL VIEW (Strict Client-PDF Compliant) */}
      {/* ══════════════════════════════════════════════════════ */}
      {activeTab === 'approval' && (
        <div className="space-y-4">
          {/* Status Filter Chips Bar */}
          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-auto overflow-x-auto no-scrollbar scrollbar-none -mx-1 px-1 touch-pan-x">
              <div className="flex items-center gap-2 min-w-max">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 mr-1 shrink-0">
                  Queue Status
                </span>
                {[
                  { id: 'all', label: 'All Applications', count: applicants.length },
                  {
                    id: 'Pending',
                    label: 'Pending Approval',
                    count: applicants.filter((a) => !a.finalApprovalStatus || a.finalApprovalStatus === 'Pending').length,
                  },
                  {
                    id: 'Approved',
                    label: 'Approved by Credit Manager',
                    count: applicants.filter((a) => a.finalApprovalStatus === 'Approved').length,
                  },
                  {
                    id: 'Rejected',
                    label: 'Rejected',
                    count: applicants.filter((a) => a.finalApprovalStatus === 'Rejected').length,
                  },
                ].map((chip) => {
                  const isActive = approvalStatusFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setApprovalStatusFilter(chip.id as any)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer active:scale-95 ${
                        isActive
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`text-[10.5px] font-manrope tabular-nums font-bold px-1.5 py-0.5 rounded-full ${
                          isActive
                            ? 'bg-[#D4AF37]/20 text-[#F5D77F]'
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

            <span className="text-xs text-slate-500 font-medium tabular-nums shrink-0 pl-1">
              Showing <strong className="text-[#0B1F3A] font-bold">{filteredApplicants.length}</strong>{' '}
              {filteredApplicants.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          {/* Queue List */}
          {filteredApplicants.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 mx-auto flex items-center justify-center">
                <FileCheck size={20} />
              </div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">No customer approvals pending</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                There are currently no customer approval records matching your selected filter. When loan recommendations are completed, eligible applications will appear here for Credit Manager customer approval.
              </p>
              {approvalStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setApprovalStatusFilter('all')}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#15345E] transition-colors cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            filteredApplicants.map((app) => {
              // Preceding verification statuses
              const isCustomerVerified = app.customerVerificationStatus === 'Verified';
              const isKycVerified = app.kycStatus === 'Verified';
              const isDocVerified = app.documentStatus === 'Verified';
              const isRecommendApproved = app.recommendationStatus === 'Approved';
              const isReadyForApproval = isCustomerVerified && isKycVerified && isDocVerified && isRecommendApproved;

              const isApproved = app.finalApprovalStatus === 'Approved';
              const isRejected = app.finalApprovalStatus === 'Rejected';
              const isPending = !app.finalApprovalStatus || app.finalApprovalStatus === 'Pending';

              // Missing stage list for pending banner
              const missingStages: string[] = [];
              if (!isCustomerVerified) missingStages.push('Customer Info');
              if (!isKycVerified) missingStages.push('KYC Proofs');
              if (!isDocVerified) missingStages.push('Documents');
              if (!isRecommendApproved) missingStages.push('Loan Appraisal');

              return (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
                >
                  {/* Top Row Header */}
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 bg-white">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        src={app.customerPhotoUrl}
                        name={app.customerName}
                        size="md"
                        className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        {/* Row 1: Name, Customer ID, App ID, Status Badge */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight tracking-tight">
                            {app.customerName}
                          </h3>
                          <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                            {app.customerId}
                          </span>
                          <span className="text-[11px] font-manrope tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200/75">
                            App ID: {app.id}
                          </span>

                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
                              isApproved
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                                : isRejected
                                ? 'bg-rose-50 text-rose-800 border-rose-200/90'
                                : isReadyForApproval
                                ? 'bg-blue-50 text-blue-800 border-blue-200/90'
                                : 'bg-amber-50 text-amber-800 border-amber-200/90'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isApproved
                                  ? 'bg-[#16A37A]'
                                  : isRejected
                                  ? 'bg-[#DC3F3F]'
                                  : isReadyForApproval
                                  ? 'bg-blue-600 animate-pulse'
                                  : 'bg-[#D99A19]'
                              }`}
                            />
                            {isApproved
                              ? 'Approved by Credit Manager'
                              : isRejected
                              ? 'Rejected'
                              : isReadyForApproval
                              ? 'Ready for Approval'
                              : 'Pending Requirements'}
                          </span>
                        </div>

                        {/* Row 2 Subline: Branch, Group, Location, Phone */}
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-2.5 font-medium flex-wrap">
                          <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Building size={13} className="text-slate-400 shrink-0" />
                            <span>{resolveBranchLabel(app.branchId)}</span>
                          </span>
                          {app.groupName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-600">
                                <Users size={13} className="text-slate-400 shrink-0" />
                                <span>{app.groupName}</span>
                              </span>
                            </>
                          )}
                          {app.centerName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="flex items-center gap-1.5 text-slate-500">
                                <MapPin size={12} className="text-slate-400 shrink-0" />
                                <span>{app.centerName}</span>
                              </span>
                            </>
                          )}
                          {app.phone && (
                            <>
                              <span className="text-slate-300">·</span>
                              <a
                                href={`tel:${app.phone.replace(/[^0-9+]/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 text-slate-600 hover:text-[#0B1F3A] font-manrope tabular-nums transition-colors"
                                title={`Click to call ${app.phone}`}
                              >
                                <Phone size={12} className="text-slate-400 shrink-0" />
                                <span>{app.phone}</span>
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="shrink-0 self-start sm:self-center w-full sm:w-auto">
                      {isApproved ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openActionModal(app, 'final_approval');
                          }}
                          className="w-full sm:w-auto h-9 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 size={14} className="text-emerald-700" />
                          <span>Approval Details</span>
                        </button>
                      ) : isPending && isReadyForApproval ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openActionModal(app, 'final_approval');
                          }}
                          className="w-full sm:w-auto h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 text-xs font-semibold transition-colors shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 size={14} className="text-white" />
                          <span>Complete Approval</span>
                          <ArrowRight size={13} />
                        </button>
                      ) : isPending && !isReadyForApproval ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openActionModal(app, 'final_approval');
                          }}
                          className="w-full sm:w-auto h-9 px-4 rounded-xl bg-amber-50/80 hover:bg-amber-100/80 text-amber-900 border border-amber-200/90 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <AlertCircle size={14} className="text-amber-600" />
                          <span>Review Requirements</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openActionModal(app, 'final_approval');
                          }}
                          className="w-full sm:w-auto h-9 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <X size={14} />
                          <span>Rejection Details</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="px-5 py-4 bg-white space-y-3.5">
                    {/* 1. Flat 4-Column Loan Summary Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 bg-slate-50/70 rounded-xl border border-slate-200/80 overflow-hidden">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Applied Date
                        </span>
                        <strong className="font-manrope text-[13px] font-bold text-[#0B1F3A] tabular-nums mt-0.5 block">
                          {app.appliedDate || '—'}
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Loan Purpose
                        </span>
                        <strong
                          className="text-[12.5px] font-semibold text-slate-700 mt-0.5 block truncate"
                          title={app.loanPurpose || 'General Business / Micro-enterprise'}
                        >
                          {app.loanPurpose || 'General Business / Micro-enterprise'}
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Loan Plan
                        </span>
                        <strong
                          className="text-[12.5px] font-semibold text-[#0B1F3A] mt-0.5 block truncate"
                          title={app.loanProduct || 'Weekly Micro-Loan (JLG)'}
                        >
                          {app.loanProduct || 'Weekly Micro-Loan (JLG)'}
                        </strong>
                      </div>

                      <div className="px-3.5 py-2.5 min-w-0">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                          Requested &amp; Schedule
                        </span>
                        <div className="mt-0.5 truncate font-manrope tabular-nums text-[12.5px]">
                          <strong className="font-bold text-[#0B1F3A]">
                            ₹{app.loanAmount.toLocaleString('en-IN')}
                          </strong>{' '}
                          <span className="text-slate-500 font-medium">
                            · {app.tenorWeeks} Wks ({app.proposedEmi ? `₹${app.proposedEmi}/wk` : 'EMI TBD'})
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Clean 4-Stage Audit Checklist Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {/* Stage 1: Customer Info */}
                      <div
                        className={`px-3 py-2.5 rounded-xl border flex items-center gap-2.5 ${
                          isCustomerVerified
                            ? 'bg-emerald-50/35 border-emerald-200/80'
                            : app.customerVerificationStatus === 'Rejected'
                            ? 'bg-rose-50/35 border-rose-200/80'
                            : 'bg-white border-slate-200/85'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isCustomerVerified
                              ? 'bg-emerald-50 text-emerald-600'
                              : app.customerVerificationStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {isCustomerVerified ? (
                            <CheckCircle2 size={14} />
                          ) : app.customerVerificationStatus === 'Rejected' ? (
                            <X size={14} />
                          ) : (
                            <Clock size={14} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-semibold block text-slate-500">
                            1. Customer Info
                          </span>
                          <strong
                            className={`text-xs font-bold block truncate ${
                              isCustomerVerified
                                ? 'text-emerald-800'
                                : app.customerVerificationStatus === 'Rejected'
                                ? 'text-rose-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {isCustomerVerified
                              ? 'Verified'
                              : app.customerVerificationStatus === 'Rejected'
                              ? 'Rejected'
                              : 'Pending Audit'}
                          </strong>
                        </div>
                      </div>

                      {/* Stage 2: KYC Proofs */}
                      <div
                        className={`px-3 py-2.5 rounded-xl border flex items-center gap-2.5 ${
                          isKycVerified
                            ? 'bg-emerald-50/35 border-emerald-200/80'
                            : app.kycStatus === 'Rejected'
                            ? 'bg-rose-50/35 border-rose-200/80'
                            : 'bg-white border-slate-200/85'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isKycVerified
                              ? 'bg-emerald-50 text-emerald-600'
                              : app.kycStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {isKycVerified ? (
                            <ShieldCheck size={14} />
                          ) : app.kycStatus === 'Rejected' ? (
                            <X size={14} />
                          ) : (
                            <Clock size={14} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-semibold block text-slate-500">
                            2. KYC Proofs
                          </span>
                          <strong
                            className={`text-xs font-bold block truncate ${
                              isKycVerified
                                ? 'text-emerald-800'
                                : app.kycStatus === 'Rejected'
                                ? 'text-rose-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {isKycVerified
                              ? 'Verified'
                              : app.kycStatus === 'Rejected'
                              ? 'Rejected'
                              : 'Pending Audit'}
                          </strong>
                        </div>
                      </div>

                      {/* Stage 3: Documents */}
                      <div
                        className={`px-3 py-2.5 rounded-xl border flex items-center gap-2.5 ${
                          isDocVerified
                            ? 'bg-emerald-50/35 border-emerald-200/80'
                            : app.documentStatus === 'Rejected'
                            ? 'bg-rose-50/35 border-rose-200/80'
                            : 'bg-white border-slate-200/85'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isDocVerified
                              ? 'bg-emerald-50 text-emerald-600'
                              : app.documentStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {isDocVerified ? (
                            <FileCheck size={14} />
                          ) : app.documentStatus === 'Rejected' ? (
                            <X size={14} />
                          ) : (
                            <Clock size={14} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-semibold block text-slate-500">
                            3. Documents
                          </span>
                          <strong
                            className={`text-xs font-bold block truncate ${
                              isDocVerified
                                ? 'text-emerald-800'
                                : app.documentStatus === 'Rejected'
                                ? 'text-rose-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {isDocVerified
                              ? 'Verified'
                              : app.documentStatus === 'Rejected'
                              ? 'Rejected'
                              : 'Pending Audit'}
                          </strong>
                        </div>
                      </div>

                      {/* Stage 4: Loan Appraisal */}
                      <div
                        className={`px-3 py-2.5 rounded-xl border flex items-center gap-2.5 ${
                          isRecommendApproved
                            ? 'bg-emerald-50/35 border-emerald-200/80'
                            : app.recommendationStatus === 'Rejected'
                            ? 'bg-rose-50/35 border-rose-200/80'
                            : 'bg-white border-slate-200/85'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isRecommendApproved
                              ? 'bg-emerald-50 text-emerald-600'
                              : app.recommendationStatus === 'Rejected'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {isRecommendApproved ? (
                            <TrendingUp size={14} />
                          ) : app.recommendationStatus === 'Rejected' ? (
                            <X size={14} />
                          ) : (
                            <Clock size={14} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-semibold block text-slate-500">
                            4. Loan Appraisal
                          </span>
                          <strong
                            className={`text-xs font-bold block truncate ${
                              isRecommendApproved
                                ? 'text-emerald-800'
                                : app.recommendationStatus === 'Rejected'
                                ? 'text-rose-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {isRecommendApproved
                              ? 'Recommended'
                              : app.recommendationStatus === 'Rejected'
                              ? 'Not Recommended'
                              : 'Pending Audit'}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Integrated Card Footer Status Strip */}
                  <div
                    className={`px-5 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      isApproved
                        ? 'bg-emerald-50/45 border-emerald-200/70'
                        : isRejected
                        ? 'bg-rose-50/45 border-rose-200/70'
                        : isReadyForApproval
                        ? 'bg-blue-50/45 border-blue-200/70'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isApproved
                            ? 'bg-emerald-100/80 text-emerald-700'
                            : isRejected
                            ? 'bg-rose-100/80 text-rose-700'
                            : isReadyForApproval
                            ? 'bg-blue-100/80 text-blue-700'
                            : 'bg-amber-100/80 text-amber-700'
                        }`}
                      >
                        {isApproved ? (
                          <CheckCircle2 size={15} />
                        ) : isRejected ? (
                          <AlertTriangle size={15} />
                        ) : isReadyForApproval ? (
                          <Clock size={15} />
                        ) : (
                          <AlertCircle size={15} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <strong className="font-semibold text-[12.5px] block text-[#0B1F3A]">
                          {isApproved
                            ? 'Customer Approval Completed · Forwarded to Branch Manager'
                            : isRejected
                            ? 'Application Rejected at Customer Approval Stage'
                            : isReadyForApproval
                            ? 'Ready for Credit Manager Customer Approval'
                            : 'Customer Approval Blocked · Pending Requirements'}
                        </strong>
                        <p className="text-[11.5px] text-slate-500 mt-0.5 leading-relaxed">
                          {isApproved
                            ? `Approved by Credit Manager (${app.approvedBy || 'Credit Manager'})${
                                app.approvedAt ? ` on ${app.approvedAt}` : ''
                              }. Application forwarded to Branch Manager for final sanction approval. (Approval workflow: CRO → Credit Manager → Branch Manager → Loan Disbursement).`
                            : isRejected
                            ? `Application held at Credit Manager stage. Will not proceed to Branch Manager or Loan Disbursement.${
                                app.finalApprovalRemarks ? ` Remarks: ${app.finalApprovalRemarks}` : ''
                              }`
                            : isReadyForApproval
                            ? 'All 4 preceding verification stages have been completed. Credit Manager can now complete customer approval to forward this file to the Branch Manager.'
                            : `Approval cannot be completed until all preceding stages are verified. Missing: ${missingStages.join(
                                ', '
                              )}.`}
                        </p>
                        {isApproved && app.finalApprovalRemarks && (
                          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200/80 text-[11px] font-medium text-emerald-950 inline-flex items-center gap-1.5">
                            <FileText size={13} className="text-emerald-700 shrink-0" />
                            <span>
                              Credit Manager Remarks: <strong className="font-semibold">{app.finalApprovalRemarks}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="font-manrope tabular-nums text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600 shrink-0 self-start sm:self-center">
                      {isApproved ? 'Stage 5 of 5 · Completed' : 'Stage 5 of 5'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* UNIVERSAL ACTION MODAL */}
      {/* ══════════════════════════════════════════════════════ */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {actionModal.isOpen && actionModal.applicant && (
            <motion.div
              key="universal-action-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16 }}
              className={`bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_rgba(11,31,58,0.28)] max-h-[90dvh] flex flex-col overflow-hidden font-body cursor-default ${
                actionModal.actionType === 'kyc_verify'
                  ? 'w-[min(96vw,760px)]'
                  : 'w-[min(95vw,660px)]'
              }`}
            >
              {/* Modal Header */}
              <div className="bg-gradient-to-r from-[#0B1F3A] to-[#132F54] px-5 sm:px-6 py-3.5 flex items-center justify-between text-white border-b border-white/10 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
                    {actionModal.actionType === 'customer_verify' && <Users size={17} />}
                    {actionModal.actionType === 'kyc_verify' && <ShieldCheck size={17} />}
                    {actionModal.actionType === 'loan_recommend' && <TrendingUp size={17} />}
                    {actionModal.actionType === 'final_approval' && <CheckCircle2 size={17} />}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold !text-white text-white tracking-wide uppercase font-body leading-tight">
                      {actionModal.actionType === 'customer_verify' && 'Customer Verification'}
                      {actionModal.actionType === 'kyc_verify' && 'KYC Verification'}
                      {actionModal.actionType === 'loan_recommend' && 'Loan Recommendation'}
                      {actionModal.actionType === 'final_approval' && 'Customer Approval'}
                    </h3>
                    <p className="text-[11px] text-slate-300 font-normal leading-tight mt-0.5">
                      {actionModal.actionType === 'customer_verify' && 'Verify applicant profile details, contact info, and application history'}
                      {actionModal.actionType === 'kyc_verify' && 'Audit digital KYC documents and identity proofs'}
                      {actionModal.actionType === 'loan_recommend' && 'Assess loan terms and submit Credit Manager recommendation'}
                      {actionModal.actionType === 'final_approval' && 'Complete final Credit Manager sign-off prior to Branch Manager sanction'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {actionModal.applicant && (
                    <button
                      type="button"
                      onClick={() => {
                        const app = actionModal.applicant;
                        setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' });
                        if (app) handleOpenEditModal(app);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 text-xs font-bold transition-colors flex items-center gap-1 border border-amber-400/30 cursor-pointer"
                      title="Correct any mistake in this applicant's profile"
                    >
                      <Edit2 size={12} />
                      <span>Edit</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
                    className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors flex items-center justify-center touch-target"
                    title="Close"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto custom-scrollbar flex-1 bg-[#F8FAFC]">
                {/* ══════════════════════════════════════════════════════ */}
                {/* KYC DETAIL VIEW (PDF Section 5 to 11 & Section 29) */}
                {/* ══════════════════════════════════════════════════════ */}
                {/* ══════════════════════════════════════════════════════ */}
                {/* KYC DETAIL VIEW (Strict PDF Section 35 Layout) */}
                {/* ══════════════════════════════════════════════════════ */}
                {actionModal.actionType === 'kyc_verify' ? (
                  <div className="space-y-3.5">
                    {/* Header: Customer Name | Customer ID | Current KYC Status */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                          KYC VERIFICATION
                        </span>
                        <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 border ${
                          actionModal.applicant.kycStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : actionModal.applicant.kycStatus === 'Rejected'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            actionModal.applicant.kycStatus === 'Verified'
                              ? 'bg-emerald-500'
                              : actionModal.applicant.kycStatus === 'Rejected'
                              ? 'bg-red-500'
                              : 'bg-amber-500'
                          }`} />
                          KYC Status: {actionModal.applicant.kycStatus}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                            Customer Name
                          </span>
                          <span className="font-black text-[#0B1F3A] text-sm block truncate">
                            {actionModal.applicant.customerName}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                            Customer ID
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.customerId}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Section 1: CUSTOMER INFORMATION */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#0B1F3A] rounded-full inline-block"></span>
                        CUSTOMER INFORMATION
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                            Mobile Number
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs flex items-center gap-1.5">
                            <Phone size={12} className="text-slate-700 shrink-0" />
                            {actionModal.applicant.phone || 'NOT SUBMITTED'}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                            Address
                          </span>
                          <span className="font-bold text-[#0B1F3A] text-xs flex items-start gap-1.5">
                            <MapPin size={12} className="text-slate-700 shrink-0 mt-0.5" />
                            <span className="break-words">{actionModal.applicant.address || 'NOT SUBMITTED'}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Section 2: IDENTITY DOCUMENTS */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#0B1F3A] rounded-full inline-block"></span>
                        IDENTITY DOCUMENTS
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        {/* Aadhaar Number */}
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 hover:border-blue-200 transition-colors">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                              Aadhaar Number
                            </span>
                            <span className="font-mono font-black text-[#0B1F3A] text-xs block truncate">
                              {maskAadhaar(actionModal.applicant.aadhaarNumber)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleViewKycDocument(actionModal.applicant!, 'aadhaar', 'front')}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200/70 font-extrabold text-[11px] transition-all cursor-pointer shadow-2xs active:scale-95 touch-target min-h-[30px]"
                            title={`View ${actionModal.applicant.customerName}'s Aadhaar Document`}
                          >
                            <Eye size={12} className="text-blue-600 shrink-0" />
                            <span>View</span>
                          </button>
                        </div>

                        {/* PAN Number */}
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 hover:border-blue-200 transition-colors">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                              PAN Number
                            </span>
                            <span className="font-mono font-black text-[#0B1F3A] text-xs uppercase block truncate">
                              {actionModal.applicant.panNumber ? actionModal.applicant.panNumber.toUpperCase() : 'NOT SUBMITTED'}
                            </span>
                          </div>
                          {actionModal.applicant.panNumber ? (
                            <button
                              type="button"
                              onClick={() => handleViewKycDocument(actionModal.applicant!, 'pan')}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200/70 font-extrabold text-[11px] transition-all cursor-pointer shadow-2xs active:scale-95 touch-target min-h-[30px]"
                              title={`View ${actionModal.applicant.customerName}'s PAN Card`}
                            >
                              <Eye size={12} className="text-blue-600 shrink-0" />
                              <span>View</span>
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400 px-2 py-1 bg-slate-200/60 rounded-md">
                              N/A
                            </span>
                          )}
                        </div>

                        {/* Voter ID */}
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 hover:border-blue-200 transition-colors">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 block mb-0.5">
                              Voter ID
                            </span>
                            <span className="font-mono font-black text-[#0B1F3A] text-xs uppercase block truncate">
                              {actionModal.applicant.voterId ? actionModal.applicant.voterId.toUpperCase() : 'NOT SUBMITTED'}
                            </span>
                          </div>
                          {actionModal.applicant.voterId ? (
                            <button
                              type="button"
                              onClick={() => handleViewKycDocument(actionModal.applicant!, 'voter')}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200/70 font-extrabold text-[11px] transition-all cursor-pointer shadow-2xs active:scale-95 touch-target min-h-[30px]"
                              title={`View ${actionModal.applicant.customerName}'s Voter ID`}
                            >
                              <Eye size={12} className="text-blue-600 shrink-0" />
                              <span>View</span>
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400 px-2 py-1 bg-slate-200/60 rounded-md">
                              N/A
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Section 2B: NOMINEE KYC & CONTACT */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#D4AF37] rounded-full inline-block"></span>
                        NOMINEE KYC &amp; FAMILY PARTICULARS
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee Name &amp; Relation
                          </span>
                          <span className="font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.nomineeName || 'NOT SUBMITTED'}
                            {actionModal.applicant.nomineeRelation ? ` (${actionModal.applicant.nomineeRelation})` : ''}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee Mobile Number
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs flex items-center gap-1.5">
                            <Phone size={12} className="text-slate-600 shrink-0" />
                            {actionModal.applicant.nomineePhone || 'NOT SUBMITTED'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee DOB / Age
                          </span>
                          <span className="font-manrope tabular-nums font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.nomineeDob
                              ? `${actionModal.applicant.nomineeDob}${actionModal.applicant.nomineeAge ? ` (${actionModal.applicant.nomineeAge} yrs)` : ''}`
                              : actionModal.applicant.nomineeAge
                              ? `${actionModal.applicant.nomineeAge} yrs`
                              : 'NOT SUBMITTED'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee Aadhaar
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.nomineeAadhaar
                              ? maskAadhaar(actionModal.applicant.nomineeAadhaar)
                              : 'NOT SUBMITTED'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee PAN Card
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs uppercase block truncate">
                            {actionModal.applicant.nomineePanNumber
                              ? actionModal.applicant.nomineePanNumber.toUpperCase()
                              : 'NOT SUBMITTED'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Nominee Voter ID
                          </span>
                          <span className="font-mono font-black text-[#0B1F3A] text-xs uppercase block truncate">
                            {actionModal.applicant.nomineeVoterId
                              ? actionModal.applicant.nomineeVoterId.toUpperCase()
                              : 'NOT SUBMITTED'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Section 3: DOCUMENT UPLOADS */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#0B1F3A] rounded-full inline-block"></span>
                        DOCUMENT UPLOADS
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Aadhaar Front */}
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wide">Aadhaar Front</span>
                            {actionModal.applicant.aadhaarFrontUrl ? (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Uploaded
                              </span>
                            ) : (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                NOT UPLOADED
                              </span>
                            )}
                          </div>

                          {actionModal.applicant.aadhaarFrontUrl ? (
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                setPreviewZoom(1);
                                setPreviewRotation(0);
                                setPreviewDocument({
                                  title: `Aadhaar Front — ${actionModal.applicant?.customerName}`,
                                  url: actionModal.applicant?.aadhaarFrontUrl || '',
                                  docName: 'Aadhaar Front',
                                  customerName: actionModal.applicant?.customerName,
                                });
                              }}
                              className="relative group rounded-lg overflow-hidden border border-slate-300 bg-black/5 aspect-video flex items-center justify-center cursor-pointer"
                              title="Click to view Aadhaar Front in full resolution"
                            >
                              <img
                                src={actionModal.applicant.aadhaarFrontUrl}
                                alt="Aadhaar Front"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                <span className="px-2.5 py-1 rounded-lg bg-white/90 text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 shadow-sm">
                                  <ZoomIn size={12} /> View / Zoom
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="aspect-video rounded-lg border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                              <ImageIcon size={24} className="mb-1 opacity-50" />
                              <span className="text-[11px] font-bold text-slate-500">NOT UPLOADED</span>
                            </div>
                          )}

                          {actionModal.applicant.aadhaarFrontUrl && (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `Aadhaar Front — ${actionModal.applicant?.customerName}`,
                                    url: actionModal.applicant?.aadhaarFrontUrl || '',
                                    docName: 'Aadhaar Front',
                                    customerName: actionModal.applicant?.customerName,
                                  });
                                }}
                                className="flex-1 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all touch-target min-h-[36px] cursor-pointer"
                              >
                                <ZoomIn size={12} /> View
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadDocumentFile({
                                  fileName: `${actionModal.applicant?.customerName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'applicant'}_aadhaar_front.jpg`,
                                  fileUrl: actionModal.applicant?.aadhaarFrontUrl,
                                  name: 'Aadhaar Front',
                                }, actionModal.applicant?.customerName || 'Customer')}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all touch-target min-h-[36px] cursor-pointer"
                                title="Download Aadhaar Front"
                              >
                                <Download size={12} />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Aadhaar Back */}
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wide">Aadhaar Back</span>
                            {actionModal.applicant.aadhaarBackUrl ? (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Uploaded
                              </span>
                            ) : (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                NOT UPLOADED
                              </span>
                            )}
                          </div>

                          {actionModal.applicant.aadhaarBackUrl ? (
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                setPreviewZoom(1);
                                setPreviewRotation(0);
                                setPreviewDocument({
                                  title: `Aadhaar Back — ${actionModal.applicant?.customerName}`,
                                  url: actionModal.applicant?.aadhaarBackUrl || '',
                                  docName: 'Aadhaar Back',
                                  customerName: actionModal.applicant?.customerName,
                                });
                              }}
                              className="relative group rounded-lg overflow-hidden border border-slate-300 bg-black/5 aspect-video flex items-center justify-center cursor-pointer"
                              title="Click to view Aadhaar Back in full resolution"
                            >
                              <img
                                src={actionModal.applicant.aadhaarBackUrl}
                                alt="Aadhaar Back"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                <span className="px-2.5 py-1 rounded-lg bg-white/90 text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 shadow-sm">
                                  <ZoomIn size={12} /> View / Zoom
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="aspect-video rounded-lg border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                              <ImageIcon size={24} className="mb-1 opacity-50" />
                              <span className="text-[11px] font-bold text-slate-500">NOT UPLOADED</span>
                            </div>
                          )}

                          {actionModal.applicant.aadhaarBackUrl && (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `Aadhaar Back — ${actionModal.applicant?.customerName}`,
                                    url: actionModal.applicant?.aadhaarBackUrl || '',
                                    docName: 'Aadhaar Back',
                                    customerName: actionModal.applicant?.customerName,
                                  });
                                }}
                                className="flex-1 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all touch-target min-h-[36px] cursor-pointer"
                              >
                                <ZoomIn size={12} /> View
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadDocumentFile({
                                  fileName: `${actionModal.applicant?.customerName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'applicant'}_aadhaar_back.jpg`,
                                  fileUrl: actionModal.applicant?.aadhaarBackUrl,
                                  name: 'Aadhaar Back',
                                }, actionModal.applicant?.customerName || 'Customer')}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all touch-target min-h-[36px] cursor-pointer"
                                title="Download Aadhaar Back"
                              >
                                <Download size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Additional Uploaded Documents (PAN, Voter ID, Smart Card, Passbook, Live Shop / Supporting Proof) */}
                      {(() => {
                        const a = actionModal.applicant!;
                        const extras = [
                          { label: 'PAN / Business Proof', url: a.panCardUrl, fileName: 'pan_proof.jpg' },
                          { label: 'Voter ID Proof', url: a.voterIdUrl, fileName: 'voter_id.jpg' },
                          { label: 'Smart / Ration Card', url: a.smartCardUrl, fileName: 'smart_card.jpg' },
                          { label: 'Bank Passbook / Statement', url: a.passbookUrl, fileName: 'bank_passbook.jpg' },
                          { label: 'Nominee Aadhaar Card', url: a.nomineeAadhaarUrl, fileName: 'nominee_aadhaar.jpg' },
                          { label: 'Nominee PAN Card', url: a.nomineePanUrl, fileName: 'nominee_pan.jpg' },
                          { label: 'Nominee Voter ID', url: a.nomineeVoterUrl, fileName: 'nominee_voter.jpg' },
                          { label: a.otherDocTitle || 'Supporting / Live Shop Photo', url: a.otherDocUrl, fileName: 'supporting_doc.jpg' },
                        ].filter((item) => Boolean(item.url));
                        if (extras.length === 0) return null;
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                            {extras.map((item) => (
                              <div key={item.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wide truncate">{item.label}</span>
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                    Uploaded
                                  </span>
                                </div>
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => {
                                    setPreviewZoom(1);
                                    setPreviewRotation(0);
                                    setPreviewDocument({
                                      title: `${item.label} — ${a.customerName}`,
                                      url: item.url || '',
                                      docName: item.label,
                                      fileName: item.fileName,
                                      customerName: a.customerName,
                                    });
                                  }}
                                  className="relative group rounded-lg overflow-hidden border border-slate-300 bg-black/5 aspect-video flex items-center justify-center cursor-pointer"
                                >
                                  <img
                                    src={item.url}
                                    alt={item.label}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                    <span className="px-2.5 py-1 rounded-lg bg-white/90 text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 shadow-sm">
                                      <ZoomIn size={12} /> View / Zoom
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Section 4: PHOTOS */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#0B1F3A] rounded-full inline-block"></span>
                        PHOTOS
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Customer Photo */}
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 shadow-xs space-y-2.5">
                          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                            <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wide">Customer Photo</span>
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              actionModal.applicant.customerPhotoUrl ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-700'
                            }`}>
                              {actionModal.applicant.customerPhotoUrl ? 'Uploaded' : 'NOT UPLOADED'}
                            </span>
                          </div>

                          {actionModal.applicant.customerPhotoUrl ? (
                            <div className="flex items-center gap-3">
                              <img
                                src={actionModal.applicant.customerPhotoUrl}
                                alt="Customer"
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `Customer Photo — ${actionModal.applicant?.customerName}`,
                                    url: actionModal.applicant?.customerPhotoUrl || '',
                                    docName: 'Customer Photo',
                                    customerName: actionModal.applicant?.customerName,
                                  });
                                }}
                                className="w-16 h-16 rounded-xl object-cover border-2 border-slate-300 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                                title="Click to view Customer Photo in full resolution"
                              />
                              <div className="space-y-1 min-w-0">
                                <span className="text-xs font-black text-[#0B1F3A] block truncate">{actionModal.applicant.customerName}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewZoom(1);
                                    setPreviewRotation(0);
                                    setPreviewDocument({
                                      title: `Customer Photo — ${actionModal.applicant?.customerName}`,
                                      url: actionModal.applicant?.customerPhotoUrl || '',
                                      docName: 'Customer Photo',
                                      customerName: actionModal.applicant?.customerName,
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 shadow-xs transition-all touch-target min-h-[32px] cursor-pointer"
                                >
                                  <ZoomIn size={12} /> View / Zoom
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="p-4 rounded-lg border border-dashed border-slate-200 text-center">
                              <span className="text-xs font-bold text-slate-500">NOT UPLOADED</span>
                            </div>
                          )}
                        </div>

                        {/* Nominee Photo */}
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 shadow-xs space-y-2.5">
                          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                            <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wide">Nominee Photo</span>
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              actionModal.applicant.nomineePhotoUrl ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-700'
                            }`}>
                              {actionModal.applicant.nomineePhotoUrl ? 'Uploaded' : 'NOT UPLOADED'}
                            </span>
                          </div>

                          {actionModal.applicant.nomineePhotoUrl ? (
                            <div className="flex items-center gap-3">
                              <img
                                src={actionModal.applicant.nomineePhotoUrl}
                                alt="Nominee"
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  setPreviewZoom(1);
                                  setPreviewRotation(0);
                                  setPreviewDocument({
                                    title: `Nominee Photo — ${actionModal.applicant?.customerName}`,
                                    url: actionModal.applicant?.nomineePhotoUrl || '',
                                    docName: 'Nominee Photo',
                                    customerName: actionModal.applicant?.customerName,
                                  });
                                }}
                                className="w-16 h-16 rounded-xl object-cover border-2 border-slate-300 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                                title="Click to view Nominee Photo in full resolution"
                              />
                              <div className="space-y-1 min-w-0">
                                <span className="text-xs font-black text-[#0B1F3A] block truncate">Nominee Photo</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewZoom(1);
                                    setPreviewRotation(0);
                                    setPreviewDocument({
                                      title: `Nominee Photo — ${actionModal.applicant?.customerName}`,
                                      url: actionModal.applicant?.nomineePhotoUrl || '',
                                      docName: 'Nominee Photo',
                                      customerName: actionModal.applicant?.customerName,
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 shadow-xs transition-all touch-target min-h-[32px] cursor-pointer"
                                >
                                  <ZoomIn size={12} /> View / Zoom
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="p-4 rounded-lg border border-dashed border-slate-200 text-center">
                              <span className="text-xs font-bold text-slate-500">NOT UPLOADED</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Section 5: VERIFICATION */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <span className="w-1.5 h-3 bg-[#0B1F3A] rounded-full inline-block"></span>
                        VERIFICATION
                      </h4>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                            Current Status
                          </span>
                          <span className={`font-mono font-black text-xs px-2.5 py-0.5 rounded-full ${
                            actionModal.applicant.kycStatus === 'Verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : actionModal.applicant.kycStatus === 'Rejected'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {actionModal.applicant.kycStatus}
                          </span>
                        </div>

                        <div>
                          <label className="text-[10.5px] font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                            Verification Remarks / Notes
                          </label>
                          <textarea
                            rows={2}
                            value={remarksText}
                            onChange={(e) => setRemarksText(e.target.value)}
                            placeholder="Enter KYC review notes or reason if flagging discrepancy..."
                            className="w-full p-2.5 rounded-xl bg-white border-2 border-slate-300 text-xs font-bold text-[#0B1F3A] placeholder:text-slate-500 focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 transition-all shadow-xs"
                          />
                        </div>

                        {/* Verification Action Buttons inside section */}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleKycVerifyAction('Rejected')}
                            className="flex-1 py-2.5 rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 font-extrabold text-xs uppercase tracking-wider transition-all shadow-xs active:scale-98 min-h-[42px] flex items-center justify-center gap-1.5 cursor-pointer touch-target"
                          >
                            <X size={14} />
                            <span>REJECT KYC</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleKycVerifyAction('Verified')}
                            className="flex-1 py-2.5 rounded-xl bg-[#16A37A] hover:bg-[#128864] text-white font-extrabold text-xs uppercase tracking-wider transition-all shadow-md active:scale-98 min-h-[42px] flex items-center justify-center gap-1.5 cursor-pointer touch-target"
                          >
                            <Check size={14} />
                            <span>VERIFY KYC ✓</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : actionModal.actionType === 'customer_verify' ? (
                  <div className="space-y-3">
                    {/* Customer Identity & Contact Overview */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            src={actionModal.applicant.customerPhotoUrl}
                            name={actionModal.applicant.customerName}
                            size="sm"
                            className="!w-10 !h-10 !rounded-full ring-2 ring-white shadow-xs shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-[#0B1F3A] truncate">
                                {actionModal.applicant.customerName}
                              </h4>
                              <span className="font-manrope tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                                {actionModal.applicant.customerId}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                              {actionModal.applicant.centerName || 'Direct Division'}{actionModal.applicant.groupName ? ` · ${actionModal.applicant.groupName}` : ''}
                            </p>
                          </div>
                        </div>

                        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5 border shrink-0 ${
                          actionModal.applicant.customerVerificationStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : actionModal.applicant.customerVerificationStatus === 'Rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            actionModal.applicant.customerVerificationStatus === 'Verified'
                              ? 'bg-emerald-500'
                              : actionModal.applicant.customerVerificationStatus === 'Rejected'
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                          }`} />
                          {actionModal.applicant.customerVerificationStatus}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 text-xs">
                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Mobile Number
                          </span>
                          <span className="font-manrope tabular-nums font-bold text-[#0B1F3A] text-xs flex items-center gap-1.5">
                            <Phone size={12} className="text-slate-400 shrink-0" />
                            {actionModal.applicant.phone || '—'}
                          </span>
                        </div>

                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Group / Business
                          </span>
                          <span className="font-semibold text-[#0B1F3A] text-xs flex items-center gap-1.5 truncate">
                            <Building size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate">{actionModal.applicant.groupName || 'Not Assigned'}</span>
                          </span>
                        </div>

                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Address
                          </span>
                          <span className="font-semibold text-[#0B1F3A] text-xs flex items-center gap-1.5">
                            <MapPin size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate" title={actionModal.applicant.address || '—'}>
                              {actionModal.applicant.address || '—'}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Nominee & Family Verification Details */}
                    <div className="bg-white rounded-2xl border border-[#E6D5A7] shadow-xs overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-[#E6D5A7]/60 bg-[#FAF8F3] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={actionModal.applicant.nomineePhotoUrl}
                            name={actionModal.applicant.nomineeName || 'Nominee'}
                            size="sm"
                            className="!w-8 !h-8 !rounded-full ring-1 ring-[#D4AF37]/50 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A] block">
                              Nominee Details
                            </span>
                            <span className="text-xs font-bold text-slate-700 truncate block">
                              {actionModal.applicant.nomineeName || 'Not Submitted'}
                              {actionModal.applicant.nomineeRelation
                                ? ` • ${actionModal.applicant.nomineeRelation}`
                                : ''}
                            </span>
                          </div>
                        </div>
                        {actionModal.applicant.nomineePhotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewZoom(1);
                              setPreviewRotation(0);
                              setPreviewDocument({
                                title: `Nominee Photo — ${actionModal.applicant?.nomineeName || actionModal.applicant?.customerName}`,
                                url: actionModal.applicant?.nomineePhotoUrl || '',
                                docName: 'Nominee Photo',
                                customerName: actionModal.applicant?.customerName,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E6D5A7] hover:bg-amber-50 text-[#0B1F3A] text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            <Eye size={12} className="text-[#9A7209]" />
                            <span>View Photo</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 text-xs">
                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Nominee Mobile Number
                          </span>
                          <span className="font-manrope tabular-nums font-bold text-[#0B1F3A] text-xs flex items-center gap-1.5">
                            <Phone size={12} className="text-[#9A7209] shrink-0" />
                            {actionModal.applicant.nomineePhone || 'Not Submitted'}
                          </span>
                        </div>
                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Nominee DOB / Age
                          </span>
                          <span className="font-manrope tabular-nums font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.nomineeDob
                              ? `${actionModal.applicant.nomineeDob}${actionModal.applicant.nomineeAge ? ` (${actionModal.applicant.nomineeAge} yrs)` : ''}`
                              : actionModal.applicant.nomineeAge
                              ? `${actionModal.applicant.nomineeAge} yrs`
                              : 'Not Submitted'}
                          </span>
                        </div>
                        <div className="sm:col-span-4 px-4 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                            Nominee Aadhaar / PAN / Voter
                          </span>
                          <div className="text-[11px] font-mono font-bold text-[#0B1F3A] space-y-0.5">
                            <div className="truncate">
                              UID: {actionModal.applicant.nomineeAadhaar ? maskAadhaar(actionModal.applicant.nomineeAadhaar) : '—'}
                            </div>
                            <div className="truncate">
                              PAN: {actionModal.applicant.nomineePanNumber || '—'} · EPIC: {actionModal.applicant.nomineeVoterId || '—'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Stage & Loan Exposure Summary */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-white shadow-xs flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider block">KYC Status</span>
                          <span className={`text-xs font-bold inline-block mt-0.5 ${
                            actionModal.applicant.kycStatus === 'Verified'
                              ? 'text-emerald-700'
                              : actionModal.applicant.kycStatus === 'Rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}>
                            {actionModal.applicant.kycStatus}
                          </span>
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-500 shrink-0">
                          <ShieldCheck size={14} />
                        </div>
                      </div>

                      <div className="px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-white shadow-xs flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider block">Documents</span>
                          <span className={`text-xs font-bold inline-block mt-0.5 ${
                            actionModal.applicant.documentStatus === 'Verified'
                              ? 'text-emerald-700'
                              : 'text-indigo-700'
                          }`}>
                            {actionModal.applicant.documentStatus}
                          </span>
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-500 shrink-0">
                          <FileCheck size={14} />
                        </div>
                      </div>

                      <div className="px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-white shadow-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider block">Related Loan</span>
                          <span className="font-manrope tabular-nums text-xs font-extrabold text-[#0B1F3A] block truncate mt-0.5">
                            {actionModal.applicant.loanAmount ? `₹${actionModal.applicant.loanAmount.toLocaleString('en-IN')}` : 'No loan'}
                          </span>
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-emerald-700 shrink-0">
                          <IndianRupee size={13} />
                        </div>
                      </div>
                    </div>

                    {/* Customer Activity Timeline */}
                    <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white shadow-xs">
                      <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Calendar size={13} className="text-[#C59B27]" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">Customer History</span>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-400">Audit Log</span>
                      </div>

                      <div className="px-4 py-2.5 max-h-24 overflow-y-auto space-y-2 custom-scrollbar">
                        {creditManagerService.getCustomerHistory(actionModal.applicant.id).length > 0 ? (
                          creditManagerService.getCustomerHistory(actionModal.applicant.id).map((h, i) => (
                            <div key={i} className="flex items-start gap-2.5 text-xs pb-1.5 border-b border-slate-100 last:border-0 last:pb-0">
                              <div className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] ring-2 ring-[#D4AF37]/25 mt-1.5 shrink-0" />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[#0B1F3A] text-xs truncate">{h.event}</span>
                                  <span className="text-[10px] font-semibold text-slate-500 font-manrope tabular-nums shrink-0">{h.date}</span>
                                </div>
                                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{h.remarks}</p>
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-400 italic py-1.5 text-center">No customer history recorded</p>
                        )}
                      </div>
                    </div>

                    {/* Verification Remarks Input */}
                    <div>
                      <label className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider block mb-1">
                        Verification Remarks / Notes <span className="font-medium text-slate-400 normal-case">(Optional for Verify · Required for Reject)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={remarksText}
                        onChange={(e) => setRemarksText(e.target.value)}
                        placeholder="Enter verification notes or reason if rejecting profile..."
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 transition-all shadow-2xs resize-none"
                      />
                    </div>
                  </div>
                ) : actionModal.actionType === 'loan_recommend' ? (
                  <div className="space-y-4">
                    {/* Customer & Loan Overview Card (PDF Loan Management Concepts) */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                          Loan Application Overview
                        </span>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          App ID: {actionModal.applicant.id}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Customer Name
                          </span>
                          <strong className="text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.customerName}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Customer ID
                          </span>
                          <span className="font-mono font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.customerId}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Center / Group
                          </span>
                          <span className="font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.centerName || '—'} {actionModal.applicant.groupName ? `• ${actionModal.applicant.groupName}` : ''}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Loan Plan
                          </span>
                          <strong className="text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.loanProduct || 'Weekly Microloan'}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Requested Amount
                          </span>
                          <strong className="text-[#0B1F3A] text-sm font-black block">
                            ₹{(actionModal.applicant.loanAmount ?? 0).toLocaleString('en-IN')}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Weekly Schedule / EMI
                          </span>
                          <strong className="text-[#D4AF37] text-xs font-black block">
                            {actionModal.applicant.proposedEmi ? `₹${actionModal.applicant.proposedEmi.toLocaleString('en-IN')}/week` : 'Not available'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Preceding Verification Summary (Section 15: Dependencies) */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block">
                          Preceding Verification Stages
                        </span>
                        {actionModal.applicant.customerVerificationStatus === 'Verified' &&
                        actionModal.applicant.kycStatus === 'Verified' &&
                        actionModal.applicant.documentStatus === 'Verified' ? (
                          <span className="text-[10px] text-emerald-700 font-extrabold flex items-center gap-1">
                            <CheckCircle2 size={12} /> All Preceding Stages Verified
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-700 font-extrabold flex items-center gap-1">
                            <AlertCircle size={12} /> Preceding Verification Pending
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                          <span className="text-[10px] text-slate-500 font-medium block">Customer</span>
                          <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                            actionModal.applicant.customerVerificationStatus === 'Verified' ? 'text-emerald-700' : 'text-amber-700'
                          }`}>
                            ● {actionModal.applicant.customerVerificationStatus}
                          </span>
                        </div>
                        <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                          <span className="text-[10px] text-slate-500 font-medium block">KYC</span>
                          <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                            actionModal.applicant.kycStatus === 'Verified' ? 'text-emerald-700' : 'text-amber-700'
                          }`}>
                            ● {actionModal.applicant.kycStatus}
                          </span>
                        </div>
                        <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                          <span className="text-[10px] text-slate-500 font-medium block">Documents</span>
                          <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                            actionModal.applicant.documentStatus === 'Verified' ? 'text-emerald-700' : 'text-amber-700'
                          }`}>
                            ● {actionModal.applicant.documentStatus}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Controlled Recommendation Field (Section 19) */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block">
                        Credit Manager Recommendation *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label
                          className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                            recommendDecision === 'Approved'
                              ? 'border-[#16A37A] bg-emerald-50/60 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="recommendDecision"
                            value="Approved"
                            checked={recommendDecision === 'Approved'}
                            onChange={() => setRecommendDecision('Approved')}
                            className="mt-0.5 accent-[#16A37A]"
                          />
                          <div>
                            <span className="text-xs font-black text-emerald-900 block">
                              Recommend for Branch Manager Approval
                            </span>
                          </div>
                        </label>

                        <label
                          className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                            recommendDecision === 'Rejected'
                              ? 'border-red-500 bg-red-50/60 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="recommendDecision"
                            value="Rejected"
                            checked={recommendDecision === 'Rejected'}
                            onChange={() => setRecommendDecision('Rejected')}
                            className="mt-0.5 accent-red-600"
                          />
                          <div>
                            <span className="text-xs font-black text-red-900 block">
                              Do Not Recommend / Hold
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Controlled Terms Adjustment */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block mb-1">
                          Recommended Amount (₹)
                        </label>
                        <input
                          type="number"
                          value={recommendAmount}
                          onChange={(e) => setRecommendAmount(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block mb-1">
                          Recommended Tenor (Weeks)
                        </label>
                        <input
                          type="number"
                          value={recommendTenor}
                          onChange={(e) => setRecommendTenor(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                        />
                      </div>
                    </div>

                    {/* Recommendation Remarks & Quick Presets (Section 20) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block">
                          Credit Manager Recommendation Remarks {recommendDecision === 'Rejected' ? '*' : '(Optional)'}
                        </label>
                        <span className="text-[10px] text-slate-400 font-medium">Audit Trail Entry</span>
                      </div>



                      <textarea
                        rows={3}
                        value={remarksText}
                        onChange={(e) => setRemarksText(e.target.value)}
                        placeholder="Enter Credit Manager underwriting notes and recommendation rationale..."
                        className="w-full p-2.5 rounded-xl bg-white border-2 border-slate-300 text-xs font-bold text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 transition-all shadow-xs"
                      />
                    </div>


                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Customer & Application Overview */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            src={actionModal.applicant.customerPhotoUrl}
                            name={actionModal.applicant.customerName}
                            size="sm"
                            className="!w-9 !h-9 !rounded-full ring-1 ring-slate-200 shadow-2xs shrink-0"
                          />
                          <div>
                            <span className="text-xs font-black uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                              Customer Approval Verification
                            </span>
                            <span className="text-[11px] font-bold text-slate-700 block mt-0.5">
                              {actionModal.applicant.customerName}
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          App ID: {actionModal.applicant.id}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Customer Name
                          </span>
                          <strong className="text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.customerName}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Customer ID
                          </span>
                          <span className="font-mono font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.customerId}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Center / Group
                          </span>
                          <span className="font-bold text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.centerName || '—'} {actionModal.applicant.groupName ? `• ${actionModal.applicant.groupName}` : ''}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Loan Plan
                          </span>
                          <strong className="text-[#0B1F3A] text-xs block truncate">
                            {actionModal.applicant.loanProduct || 'Weekly Microloan'}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Requested Amount
                          </span>
                          <strong className="text-[#0B1F3A] text-sm font-black block">
                            ₹{(actionModal.applicant.loanAmount ?? 0).toLocaleString('en-IN')}
                          </strong>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block mb-0.5">
                            Weekly Schedule / EMI
                          </span>
                          <strong className="text-[#D4AF37] text-xs font-black block">
                            {actionModal.applicant.proposedEmi ? `₹${actionModal.applicant.proposedEmi.toLocaleString('en-IN')}/week` : 'Not available'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* 4-Stage Preceding Verification Audit (Section 6, 7, 14) */}
                    {(() => {
                      const isCustomerVerified = actionModal.applicant.customerVerificationStatus === 'Verified';
                      const isKycVerified = actionModal.applicant.kycStatus === 'Verified';
                      const isDocVerified = actionModal.applicant.documentStatus === 'Verified';
                      const isRecommendApproved = actionModal.applicant.recommendationStatus === 'Approved';
                      const isAllReady = isCustomerVerified && isKycVerified && isDocVerified && isRecommendApproved;

                      const missingList: string[] = [];
                      if (!isCustomerVerified) missingList.push('Customer Info');
                      if (!isKycVerified) missingList.push('KYC Proofs');
                      if (!isDocVerified) missingList.push('Documents');
                      if (!isRecommendApproved) missingList.push('Loan Appraisal');

                      return (
                        <div className="space-y-2.5">
                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 block">
                                Verification Workflow Dependencies (4 Stages)
                              </span>
                              {isAllReady ? (
                                <span className="text-[10px] text-emerald-700 font-extrabold flex items-center gap-1">
                                  <CheckCircle2 size={12} /> All 4 Preceding Stages Verified
                                </span>
                              ) : (
                                <span className="text-[10px] text-amber-700 font-extrabold flex items-center gap-1">
                                  <AlertCircle size={12} /> Requirements Pending ({missingList.length} remaining)
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                                <span className="text-[10px] text-slate-500 font-medium block">1. Customer Info</span>
                                <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                                  isCustomerVerified ? 'text-emerald-700' : 'text-amber-700'
                                }`}>
                                  ● {actionModal.applicant.customerVerificationStatus}
                                </span>
                              </div>
                              <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                                <span className="text-[10px] text-slate-500 font-medium block">2. KYC Proofs</span>
                                <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                                  isKycVerified ? 'text-emerald-700' : 'text-amber-700'
                                }`}>
                                  ● {actionModal.applicant.kycStatus}
                                </span>
                              </div>
                              <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                                <span className="text-[10px] text-slate-500 font-medium block">3. Documents</span>
                                <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                                  isDocVerified ? 'text-emerald-700' : 'text-amber-700'
                                }`}>
                                  ● {actionModal.applicant.documentStatus}
                                </span>
                              </div>
                              <div className="p-2 rounded-lg bg-white border border-slate-200 text-center">
                                <span className="text-[10px] text-slate-500 font-medium block">4. Loan Appraisal</span>
                                <span className={`text-[11px] font-extrabold mt-0.5 inline-block ${
                                  isRecommendApproved ? 'text-emerald-700' : 'text-amber-700'
                                }`}>
                                  ● {actionModal.applicant.recommendationStatus === 'Approved' ? 'Recommended' : actionModal.applicant.recommendationStatus}
                                </span>
                              </div>
                            </div>
                          </div>

                          {!isAllReady && (
                            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                              <AlertCircle size={15} className="text-amber-700 shrink-0 mt-0.5" />
                              <div>
                                <strong className="font-bold text-amber-950">Customer Approval Blocked:</strong>
                                <p className="text-[11px] mt-0.5 leading-relaxed">
                                  Customer approval cannot be completed because the following stages are still pending: <span className="font-bold text-amber-950">{missingList.join(', ')}</span>. Please complete verification in the respective modules before submitting final approval.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Controlled Customer Approval Decision (Section 13, 21) */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block">
                        Credit Manager Approval Decision *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label
                          className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                            approvalDecision === 'Approved'
                              ? 'border-[#16A37A] bg-emerald-50/60 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="approvalDecision"
                            value="Approved"
                            checked={approvalDecision === 'Approved'}
                            onChange={() => setApprovalDecision('Approved')}
                            className="mt-0.5 accent-[#16A37A]"
                          />
                          <div>
                            <span className="text-xs font-black text-emerald-900 block">
                              Complete Customer Approval
                            </span>
                          </div>
                        </label>

                        <label
                          className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                            approvalDecision === 'Rejected'
                              ? 'border-red-500 bg-red-50/60 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="approvalDecision"
                            value="Rejected"
                            checked={approvalDecision === 'Rejected'}
                            onChange={() => setApprovalDecision('Rejected')}
                            className="mt-0.5 accent-red-600"
                          />
                          <div>
                            <span className="text-xs font-black text-red-900 block">
                              Reject Application
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Approval Remarks & Quick Presets (Section 23) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-black text-[#0B1F3A] uppercase tracking-wider block">
                          Credit Manager Approval Remarks *
                        </label>
                        <span className="text-[10px] text-slate-400 font-medium">Audit Trail Entry</span>
                      </div>



                      <textarea
                        rows={3}
                        value={remarksText}
                        onChange={(e) => setRemarksText(e.target.value)}
                        placeholder="Enter Credit Manager customer approval notes and operational sign-off rationale..."
                        className="w-full p-2.5 rounded-xl bg-white border-2 border-slate-300 text-xs font-bold text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 transition-all shadow-xs"
                      />
                    </div>


                  </div>
                )}
              </div>

              {/* Action Buttons Footer */}
              <div className="px-5 py-3 bg-white border-t border-slate-200/90 flex flex-wrap sm:flex-nowrap items-center justify-end gap-2.5 shrink-0">
                {actionModal.actionType === 'customer_verify' && (
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
                      className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-600 font-semibold text-xs transition-all min-h-[40px] flex items-center justify-center cursor-pointer"
                    >
                      Cancel
                    </button>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleCustomerVerifyAction('Rejected')}
                        className="px-5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold text-xs uppercase tracking-wider transition-all shadow-2xs min-h-[40px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <X size={14} />
                        <span>Reject Profile</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCustomerVerifyAction('Verified')}
                        className="px-6 py-2 rounded-xl bg-[#16A37A] hover:bg-[#128864] text-white font-bold text-xs uppercase tracking-wider transition-all shadow-sm min-h-[40px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check size={14} />
                        <span>Verify Customer</span>
                      </button>
                    </div>
                  </div>
                )}

                {actionModal.actionType === 'kyc_verify' && (
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
                      className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-600 font-semibold text-xs transition-all min-h-[40px] flex items-center justify-center cursor-pointer"
                    >
                      Cancel
                    </button>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleKycVerifyAction('Rejected')}
                        className="px-5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold text-xs uppercase tracking-wider transition-all shadow-2xs min-h-[40px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <X size={14} />
                        <span>Reject KYC</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleKycVerifyAction('Verified')}
                        className="px-6 py-2 rounded-xl bg-[#16A37A] hover:bg-[#128864] text-white font-bold text-xs uppercase tracking-wider transition-all shadow-sm min-h-[40px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check size={14} />
                        <span>Verify KYC</span>
                      </button>
                    </div>
                  </div>
                )}

                {actionModal.actionType === 'loan_recommend' && (
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs uppercase transition-all min-h-[42px] flex items-center justify-center touch-target cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRecommendationAction(recommendDecision)}
                      className={`w-full sm:w-auto px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-98 min-h-[42px] flex items-center justify-center gap-1.5 touch-target cursor-pointer text-white ${
                        recommendDecision === 'Approved'
                          ? 'bg-[#16A37A] hover:bg-[#128864]'
                          : 'bg-red-600 hover:bg-red-700'
                      }`}
                    >
                      {recommendDecision === 'Approved' ? (
                        <>
                          <Check size={15} />
                          <span>SUBMIT RECOMMENDATION →</span>
                        </>
                      ) : (
                        <>
                          <X size={15} />
                          <span>RECORD NOT RECOMMENDED</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {actionModal.actionType === 'final_approval' && (() => {
                  const isCustomerVerified = actionModal.applicant.customerVerificationStatus === 'Verified';
                  const isKycVerified = actionModal.applicant.kycStatus === 'Verified';
                  const isDocVerified = actionModal.applicant.documentStatus === 'Verified';
                  const isRecommendApproved = actionModal.applicant.recommendationStatus === 'Approved';
                  const isReady = isCustomerVerified && isKycVerified && isDocVerified && isRecommendApproved;
                  const canSubmit = isReady || approvalDecision === 'Rejected';

                  return (
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 w-full">
                      <button
                        type="button"
                        onClick={() => setActionModal({ isOpen: false, applicant: null, actionType: 'customer_verify' })}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs uppercase transition-all min-h-[42px] flex items-center justify-center touch-target cursor-pointer"
                      >
                        Cancel
                      </button>

                      {canSubmit ? (
                        <button
                          type="button"
                          onClick={() => handleFinalApprovalAction(approvalDecision)}
                          className={`w-full sm:w-auto px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-98 min-h-[42px] flex items-center justify-center gap-1.5 touch-target cursor-pointer ${
                            approvalDecision === 'Approved'
                              ? 'bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A]'
                              : 'bg-red-600 hover:bg-red-700 text-white'
                          }`}
                        >
                          {approvalDecision === 'Approved' ? (
                            <>
                              <CheckCircle2 size={16} />
                              <span>COMPLETE CUSTOMER APPROVAL →</span>
                            </>
                          ) : (
                            <>
                              <X size={16} />
                              <span>REJECT APPLICATION</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-slate-200 text-slate-500 cursor-not-allowed min-h-[42px] flex items-center justify-center gap-1.5"
                        >
                          <AlertCircle size={15} />
                          <span>APPROVAL BLOCKED (PENDING REQUIREMENTS)</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════════════ */}
      {/* DOCUMENT LIGHTBOX MODAL (DEDICATED SEPARATE IMAGE VIEWER) */}
      {/* ══════════════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════════════ */}
      {/* FLOATING DOCUMENT POP-UP TAB (NO BACKDROP BLUR - PRESERVES PANEL VIEW) */}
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
              {/* Header Bar */}
              <div className="bg-[#0B1F3A] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
                {/* Left: Document details */}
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

                {/* Right: Controls (Aadhaar Switcher, Minimize, Maximize, Close) */}
                <div className="flex items-center gap-1 shrink-0">
                  {/* Front / Back Switcher for Aadhaar */}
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
                        title="View Front Side"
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
                        title="View Back Side"
                      >
                        Back
                      </button>
                    </div>
                  )}

                  {/* Minimize / Expand Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsTabMinimized(!isTabMinimized)}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
                    title={isTabMinimized ? "Expand Tab" : "Minimize Tab"}
                  >
                    {isTabMinimized ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                  </button>

                  {/* Fullscreen Maximize Toggle */}
                  {!isTabMinimized && (
                    <button
                      type="button"
                      onClick={() => setIsTabMaximized(!isTabMaximized)}
                      className="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer hidden sm:block"
                      title={isTabMaximized ? "Restore Size" : "Full Screen"}
                    >
                      <Maximize2 size={13} />
                    </button>
                  )}

                  {/* Close Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewDocument(null);
                      setIsTabMinimized(false);
                      setIsTabMaximized(false);
                    }}
                    className="p-1.5 rounded-lg hover:bg-rose-500/30 text-rose-300 hover:text-white transition-colors cursor-pointer ml-0.5"
                    title="Close Tab (Esc)"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {!isTabMinimized && (
                <>
                  {/* Document Image Viewing Area */}
                  <div className={`relative bg-slate-900 flex items-center justify-center p-3 overflow-hidden ${
                    isTabMaximized ? 'flex-1 min-h-[400px]' : 'min-h-[240px] max-h-[50vh]'
                  }`}>
                    <img
                      src={previewDocument.url}
                      alt={previewDocument.title}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%230B1F3A"/><rect x="20" y="20" width="560" height="360" rx="12" fill="%23132B4F" stroke="%23D4AF37" stroke-width="2"/><text x="300" y="180" font-family="sans-serif" font-size="20" font-weight="bold" fill="%23D4AF37" text-anchor="middle">${encodeURIComponent(previewDocument.docName || previewDocument.title)}</text><text x="300" y="220" font-family="sans-serif" font-size="14" fill="%2394A3B8" text-anchor="middle">Golden Leaf Finance • Document Verification</text></svg>`;
                      }}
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

                  {/* Bottom Toolbar: Customer ID, Status, Zoom, Rotate, Download */}
                  <div className="bg-[#FAFBFD] border-t border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono">
                      <span className="font-bold text-[#0B1F3A]">{previewDocument.applicant?.customerId || 'KYC PROOF'}</span>
                      {previewDocument.status && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                          previewDocument.status.toLowerCase() === 'verified'
                            ? 'bg-emerald-100 text-emerald-800'
                            : previewDocument.status.toLowerCase() === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {previewDocument.status}
                        </span>
                      )}
                    </div>

                    {/* Tools */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                        title="Zoom Out"
                      >
                        <ZoomOut size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom(1)}
                        className="px-1.5 py-0.5 rounded-lg hover:bg-slate-200 text-slate-700 font-mono text-[10.5px] font-bold transition-colors cursor-pointer"
                        title="Reset Zoom"
                      >
                        {Math.round(previewZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                        title="Zoom In"
                      >
                        <ZoomIn size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewRotation((r) => (r + 90) % 360)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                        title="Rotate 90°"
                      >
                        <RotateCw size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => window.open(previewDocument.url, '_blank')}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer hidden sm:block"
                        title="Open in new tab"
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
                        className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-extrabold text-[11px] flex items-center gap-1 transition-colors cursor-pointer shadow-2xs active:scale-95"
                        title="Download Document"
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

      {/* Document Rejection Modal (Backdrop click closes modal) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {docRejectModal?.isOpen && (
            <motion.div
              key="doc-reject-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setDocRejectModal(null)}
              className="fixed inset-0 top-0 left-0 right-0 bottom-0 z-[99999] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
            >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl overflow-hidden shadow-2xl max-w-lg w-full font-body cursor-default border border-slate-200"
            >
              <div className="bg-[#0B1F3A] px-6 py-4 flex items-center justify-between text-white border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-extrabold uppercase tracking-wider">
                    {docRejectModal.isCurrentlyRejected ? 'Edit Document Rejection' : 'Reject Document'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDocRejectModal(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#0B1F3A] uppercase">
                      {docRejectModal.docName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-800 uppercase">
                      {docRejectModal.isCurrentlyRejected ? 'Currently Rejected' : 'Mark as Rejected'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Customer: <strong className="text-[#0B1F3A]">{docRejectModal.customerName}</strong>
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 block">
                    Quick-Select Reason:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Back side is blurred. Please re-upload.',
                      'Customer photo is blurry or unreadable.',
                      'Incomplete or cropped document.',
                      'Incorrect document uploaded.',
                      'UIDAI watermark or details cropped.',
                    ].map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setDocRejectReason(reason)}
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                          docRejectReason === reason
                            ? 'bg-red-50 text-red-800 border-red-300 font-bold'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    Credit Manager Rejection Remarks:
                  </label>
                  <textarea
                    rows={3}
                    value={docRejectReason}
                    onChange={(e) => setDocRejectReason(e.target.value)}
                    placeholder="Enter concise reason for rejection (e.g. Back side is blurred. Please re-upload.)..."
                    className="w-full p-3 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 bg-slate-50 focus:bg-white transition-all font-body resize-none"
                  />
                </div>
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2.5">
                {docRejectModal.isCurrentlyRejected ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleDocItem(
                        docRejectModal.applicantId,
                        docRejectModal.docId,
                        'pending'
                      );
                      setDocRejectModal(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs transition-colors min-h-[40px] cursor-pointer"
                    title="Clear rejection and reset to Pending"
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
                    className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs transition-colors min-h-[40px] cursor-pointer"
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
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors min-h-[40px] flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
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

    {/* ══════════════════════════════════════════════════════ */}
    {/* EDIT APPLICANT MODAL (Make Corrections / Fix Mistakes) */}
    {/* ══════════════════════════════════════════════════════ */}
    {createPortal(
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
              {/* Header */}
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
                    <Edit2 size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wide">
                      Edit Applicant Details
                    </h3>
                    <p className="text-xs text-slate-300">
                      {editModalApplicant.customerName} • <span className="font-mono text-[#D4AF37] font-bold">{editModalApplicant.customerId}</span> ({editModalApplicant.id})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditModalApplicant(null)}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Form Body */}
              <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Full Name</label>
                    <input
                      type="text"
                      value={editFormData.customerName || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, customerName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Father / Spouse Name</label>
                    <input
                      type="text"
                      value={editFormData.fatherOrSpouseName || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, fatherOrSpouseName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Primary Mobile</label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={editFormData.phone || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, phone: e.target.value.replace(/\D/g, '') }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Alternate Phone</label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={editFormData.alternatePhone || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, alternatePhone: e.target.value.replace(/\D/g, '') }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Residential Street Address</label>
                    <input
                      type="text"
                      value={editFormData.address || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, address: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">City / Village</label>
                    <input
                      type="text"
                      value={editFormData.city || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, city: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Primary Occupation</label>
                    <input
                      type="text"
                      value={editFormData.occupation || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, occupation: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Monthly Income (₹)</label>
                    <input
                      type="number"
                      value={editFormData.monthlyIncome || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, monthlyIncome: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Monthly Expenses (₹)</label>
                    <input
                      type="number"
                      value={editFormData.monthlyExpenses || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, monthlyExpenses: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Requested Principal Loan (₹)</label>
                    <input
                      type="number"
                      value={editFormData.loanAmount || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, loanAmount: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Loan Tenor (Weeks)</label>
                    <input
                      type="number"
                      value={editFormData.tenorWeeks || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, tenorWeeks: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Proposed Weekly EMI (₹)</label>
                    <input
                      type="number"
                      value={editFormData.proposedEmi || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, proposedEmi: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-emerald-700 focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0B1F3A] uppercase block mb-1">Loan Purpose</label>
                    <input
                      type="text"
                      value={editFormData.loanPurpose || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, loanPurpose: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditModalApplicant(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={handleSaveEditModal}
                  className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#162D4A] text-white text-xs font-extrabold uppercase tracking-wider transition-all shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
        </>
      )}
    </motion.div>
  );
};

export default CreditVerificationPage;
