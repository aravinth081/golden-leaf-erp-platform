// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Detail & Lifecycle Modal
// Role-Based Actions • Credit Verification • Pre-Closure 3-Step Lifecycle
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, CheckCircle2, AlertTriangle, Printer, RotateCcw,
  CheckSquare, ArrowRight, ShieldCheck, DollarSign,
  FileText, Store, User, Building, MapPin, Receipt, Award,
  RefreshCw, Clock, CalendarDays, Scale, Search
} from 'lucide-react';
import {
  type BusinessLoanRecord,
  type BusinessLoanStatus,
} from '../../../../types/businessLoan.types';
import { businessLoanService } from '../../../../services/businessLoanService';
import { saveDailyBranchEODSnapshot } from '../../../../services/dailyBranchEodService';
import { getTodayStr } from '../../../../services/gpsAttendanceService';
import { useAuthStore, useUIStore } from '../../../../store';
import { parseEditableInt, parseEditableNumber, toNumericValue } from '../../../../utils/numericInput';
import {
  generateBusinessLoanSchedule,
  type BusinessInstallmentStatus,
  type BusinessLoanDocLanguage,
  type BusinessLoanDocumentSection,
} from '../../../../utils/businessLoanSchedule';
import {
  LOAN_TERMS_28_CLAUSES,
  ELECTRONIC_RECORD_DECLARATIONS,
  DELINQUENT_HANDLING_CHARGES,
} from '../../../../data/loanTermsData';

interface BusinessLoanDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: BusinessLoanRecord | null;
  onLoanUpdated: (updatedLoan: BusinessLoanRecord) => void;
  onOpenSanctionLetter: (loan: BusinessLoanRecord, section?: BusinessLoanDocumentSection) => void;
  onOpenReceipt: (loan: BusinessLoanRecord, receipt: any) => void;
  onOpenNOC: (loan: BusinessLoanRecord) => void;
}

export const BusinessLoanDetailModal: React.FC<BusinessLoanDetailModalProps> = ({
  isOpen,
  onClose,
  loan,
  onLoanUpdated,
  onOpenSanctionLetter,
  onOpenReceipt,
  onOpenNOC,
}) => {
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = (currentUser?.customClaims?.role || '').toLowerCase();
  const isCRO = rawRole === 'collection_agent' || rawRole === 'recovery_officer';
  const isCM = rawRole === 'credit_manager' || rawRole === 'admin';
  const isBM = rawRole === 'branch_manager' || rawRole === 'admin';
  const isAdmin = rawRole === 'admin';
  const { addToast } = useUIStore();

  // Action states
  const [returnReason, setReturnReason] = useState('');
  const [isReturnInputOpen, setIsReturnInputOpen] = useState(false);
  const [resubmitNotes, setResubmitNotes] = useState('');
  const [isResubmitOpen, setIsResubmitOpen] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [disbursementMode, setDisbursementMode] = useState<'NEFT' | 'IMPS' | 'RTGS' | 'CHEQUE'>('NEFT');
  const [isDisburseModalOpen, setIsDisburseModalOpen] = useState(false);

  // Collection recording
  const [collectionAmount, setCollectionAmount] = useState<number | ''>(loan?.exactEmiPerPeriod || 1800);
  const [installmentsCovered, setInstallmentsCovered] = useState<number | ''>(1);
  const [collectionType, setCollectionType] = useState<'STANDARD' | 'ADVANCE'>('STANDARD');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'NEFT'>('CASH');
  const [isCollectionOpen, setIsCollectionOpen] = useState(false);

  // Pre-closure
  const [preClosureRemarks, setPreClosureRemarks] = useState('');
  const [isPreClosureOpen, setIsPreClosureOpen] = useState(false);

  // Detail modal tabs: Overview, Repayment Schedule, Terms & Conditions
  const [activeTab, setActiveTab] = useState<'overview' | 'schedule' | 'terms'>('overview');
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | 'PAID' | 'OVERDUE' | 'UPCOMING'>('ALL');
  const [termsLang, setTermsLang] = useState<BusinessLoanDocLanguage>('en');
  const [termsQuery, setTermsQuery] = useState('');

  useEffect(() => {
    setActiveTab('overview');
    setScheduleFilter('ALL');
    setTermsQuery('');
    setCollectionAmount(loan?.exactEmiPerPeriod || 1800);
    setInstallmentsCovered(1);
  }, [loan?.id]);

  const schedule = useMemo(() => (loan ? generateBusinessLoanSchedule(loan) : null), [loan]);

  const filteredScheduleRows = useMemo(() => {
    if (!schedule) return [];
    if (scheduleFilter === 'ALL') return schedule.rows;
    if (scheduleFilter === 'UPCOMING') {
      return schedule.rows.filter((r) => r.status === 'UPCOMING' || r.status === 'DUE_TODAY');
    }
    return schedule.rows.filter((r) => r.status === scheduleFilter);
  }, [schedule, scheduleFilter]);

  const filteredClauses = useMemo(() => {
    const q = termsQuery.trim().toLowerCase();
    if (!q) return LOAN_TERMS_28_CLAUSES;
    return LOAN_TERMS_28_CLAUSES.filter(
      (c) =>
        c.titleEn.toLowerCase().includes(q) ||
        c.titleTa.toLowerCase().includes(q) ||
        c.textEn.toLowerCase().includes(q) ||
        c.textTa.toLowerCase().includes(q) ||
        String(c.number) === q
    );
  }, [termsQuery]);

  if (!isOpen || !loan || !schedule) return null;

  const renderInstallmentStatusBadge = (status: BusinessInstallmentStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
            Paid
          </span>
        );
      case 'OVERDUE':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">
            Overdue
          </span>
        );
      case 'DUE_TODAY':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
            Due Today
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
            Upcoming
          </span>
        );
    }
  };

  // Status Badge Component
  const renderStatusBadge = (status: BusinessLoanStatus) => {
    switch (status) {
      case 'SUBMITTED_BY_CRO':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
            ● SUBMITTED BY CRO
          </span>
        );
      case 'RETURNED_TO_CRO':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
            ⚠ RETURNED TO CRO
          </span>
        );
      case 'BRANCH_VERIFIED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
            ★ BRANCH VERIFIED (AWAITING UTR)
          </span>
        );
      case 'ACTIVE_COLLECTING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
            ✓ ACTIVE – COLLECTING
          </span>
        );
      case 'PRE_CLOSURE_REQUESTED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-50 text-red-800 border border-red-300">
            ⧗ PRE-CLOSURE REQUESTED
          </span>
        );
      case 'CLOSED_NOC_ISSUED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-300">
            ✔ CLOSED & NOC ISSUED
          </span>
        );
      default:
        return null;
    }
  };

  // Credit Manager Return to CRO
  const handleReturnToCro = () => {
    if (!returnReason.trim()) {
      addToast({ type: 'error', title: 'Reason Mandatory', message: 'Please specify the KYC or document correction needed.' });
      return;
    }
    const updated = businessLoanService.returnToCro(loan.id, returnReason, currentUser?.displayName || 'Credit Manager');
    addToast({ type: 'info', title: 'Application Returned to CRO', message: 'CRO notified with correction notes.' });
    onLoanUpdated(updated);
    setIsReturnInputOpen(false);
  };

  // CRO Resubmit Application with Corrections
  const handleResubmitCro = () => {
    if (!resubmitNotes.trim()) {
      addToast({ type: 'warning', title: 'Correction Notes Required', message: 'Please specify the corrections made.' });
      return;
    }
    const updated = businessLoanService.resubmitByCro(
      loan.id,
      resubmitNotes,
      currentUser?.displayName || 'CRO'
    );
    addToast({ type: 'success', title: 'Application Resubmitted', message: 'Application sent back to Credit Manager for verification.' });
    onLoanUpdated(updated);
    setIsResubmitOpen(false);
  };

  // Credit Manager Approve Docs
  const handleApproveCredit = () => {
    const updated = businessLoanService.verifyByCreditManager(loan.id, currentUser?.displayName || 'Credit Manager');
    addToast({ type: 'success', title: 'KYC & Documents Approved', message: 'Application passed to Branch Manager for sanction.' });
    onLoanUpdated(updated);
  };

  // Branch Manager Sanction
  const handleSanctionLoan = () => {
    const updated = businessLoanService.sanctionByBranchManager(loan.id, currentUser?.displayName || 'Branch Manager');
    addToast({ type: 'success', title: 'Loan Sanctioned', message: 'Endorsed for branch target. Awaiting Admin UTR release.' });
    onLoanUpdated(updated);
  };

  // Admin Release UTR & Disburse
  const handleDisburseAdmin = () => {
    if (!utrInput.trim()) {
      addToast({ type: 'error', title: 'UTR Number Mandatory', message: 'Please enter bank NEFT/IMPS reference number.' });
      return;
    }
    const updated = businessLoanService.disburseByAdmin(loan.id, utrInput, disbursementMode, currentUser?.displayName || 'Admin');
    addToast({ type: 'success', title: 'Loan Disbursed', message: 'Funds released. Account moved to Active Collection Schedule.' });
    onLoanUpdated(updated);
    setIsDisburseModalOpen(false);
  };

  // Collect Installment
  const handleRecordCollection = () => {
    const numericAmount = toNumericValue(collectionAmount);
    const numericInstallments = Math.max(1, toNumericValue(installmentsCovered, 1));
    if (numericAmount <= 0) {
      addToast({ type: 'error', title: 'Invalid Amount', message: 'Enter a valid collection amount.' });
      return;
    }
    const { loan: updated, receipt } = businessLoanService.recordCollection(
      loan.id,
      numericAmount,
      numericInstallments,
      collectionType,
      paymentMode,
      currentUser?.employeeId || loan.originatingCroId,
      currentUser?.displayName || loan.originatingCroName,
      'Installment collected on-site.'
    );
    try {
      saveDailyBranchEODSnapshot(getTodayStr());
    } catch {}
    addToast({ type: 'success', title: 'Collection Receipt Generated', message: `Collected ₹${numericAmount.toLocaleString('en-IN')}.` });
    onLoanUpdated(updated);
    setIsCollectionOpen(false);
    onOpenReceipt(updated, receipt);
  };

  // Pre-Closure Step 1: CRO Initiates
  const handleCroInitiatePreClosure = () => {
    if (!preClosureRemarks.trim()) {
      addToast({ type: 'error', title: 'Remarks Mandatory', message: 'Enter reason for early pre-closure.' });
      return;
    }
    const updated = businessLoanService.initiatePreClosure(
      loan.id,
      currentUser?.employeeId || loan.originatingCroId,
      currentUser?.displayName || loan.originatingCroName,
      preClosureRemarks
    );
    addToast({ type: 'info', title: 'Pre-Closure Step 1 Initiated', message: 'Forwarded to Branch Manager for zero-dues check.' });
    onLoanUpdated(updated);
    setIsPreClosureOpen(false);
  };

  // Pre-Closure Step 2: Branch Manager Verifies
  const handleBmVerifyPreClosure = () => {
    const updated = businessLoanService.verifyPreClosureByBm(loan.id, currentUser?.displayName || 'Branch Manager');
    addToast({ type: 'success', title: 'Step 2: Zero Dues Verified', message: 'Forwarded to Admin for final closure & NOC issuance.' });
    onLoanUpdated(updated);
  };

  // Pre-Closure Step 3: Admin Approves & Issues NOC
  const handleAdminApprovePreClosure = () => {
    const updated = businessLoanService.approvePreClosureByAdmin(loan.id, currentUser?.displayName || 'Admin');
    addToast({ type: 'success', title: 'Step 3: Loan Closed & NOC Issued', message: 'No Objection Certificate generated.' });
    onLoanUpdated(updated);
    onOpenNOC(updated);
  };

  const modalContent = (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col font-body text-xs"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0B1F3A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-black tracking-tight">{loan.customerName}</h2>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/10 text-gray-200">
                  {loan.id}
                </span>
                {renderStatusBadge(loan.status)}
              </div>
              <p className="text-[11px] text-gray-300">
                {loan.businessName} • {loan.branchName} • Originated By: {loan.originatingCroName} ({loan.originatingCroId})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => onOpenSanctionLetter(loan, 'all')}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all min-h-[36px]"
              >
                <FileText size={14} />
                <span>Sanction, Schedule &amp; T&amp;C</span>
              </button>
              {loan.status === 'CLOSED_NOC_ISSUED' && (
                <button
                  type="button"
                  onClick={() => onOpenNOC(loan)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all min-h-[36px]"
                >
                  <Award size={14} />
                  <span>View NOC</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition-all cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Return Reason Warning (if returned) */}
          {loan.status === 'RETURNED_TO_CRO' && (
            <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex items-start gap-2 text-amber-900">
              <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Returned to CRO by {loan.cmReviewedBy}:</strong> {loan.returnReason}
                <div className="text-[10px] text-amber-700 mt-0.5">
                  Remarks: {loan.cmRemarks}
                </div>
              </div>
            </div>
          )}

          {/* Sleek Tab Bar */}
          <div className="px-4 sm:px-6 bg-[#F8FAFC] border-b border-gray-200 flex items-center gap-1 overflow-x-auto shrink-0">
            {[
              { id: 'overview' as const, label: 'Loan Overview', icon: Store, badge: null },
              {
                id: 'schedule' as const,
                label: 'Repayment Schedule',
                icon: CalendarDays,
                badge: String(schedule.rows.length),
              },
              {
                id: 'terms' as const,
                label: 'Terms & Conditions',
                icon: Scale,
                badge: `${LOAN_TERMS_28_CLAUSES.length} Clauses`,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2.5 border-b-2 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'border-[#D4AF37] text-[#0B1F3A] bg-white'
                      : 'border-transparent text-gray-500 hover:text-[#0B1F3A]'
                  }`}
                >
                  <Icon size={14} className={isActive ? 'text-[#D4AF37]' : 'text-gray-400'} />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
                          : 'bg-gray-200/70 text-gray-600'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Modal Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5 grow">
            {activeTab === 'overview' && (
              <>
                {/* Quick Metrics Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50 p-3.5 rounded-2xl border border-gray-200">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Sanctioned Amount</span>
                    <strong className="text-emerald-800 text-sm font-bold">₹{loan.sanctionedAmount.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Net Disbursal</span>
                    <strong className="text-gray-900 font-mono">₹{loan.netDisbursementAmount.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Installment (EMI)</span>
                    <strong className="text-[#0B1F3A] font-bold">
                      ₹{loan.exactEmiPerPeriod.toLocaleString('en-IN')} / {loan.collectionFrequency === 'Daily' ? 'Day' : loan.collectionFrequency === 'Weekly' ? 'Wk' : 'Mo'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Balance Pending</span>
                    <strong className="text-red-700 font-bold">₹{loan.pendingOutstandingBalance.toLocaleString('en-IN')}</strong>
                  </div>
                </div>

                {/* Authorized Rate Slab & Fee Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF8F3] p-3 rounded-2xl border border-[#E6D5A7] text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#7A5A0B] block">Interest Rate</span>
                    <strong className="text-[#0B1F3A] font-mono">
                      {loan.interestRateAnnual}% p.a. ({loan.interestType})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#7A5A0B] block">Processing &amp; Documentation Fee</span>
                    <strong className="text-[#0B1F3A] font-mono">
                      ₹{(
                        loan.combinedProcessingDocFeeAmount ??
                        (Number(loan.processingFeeAmount || 0) + Number(loan.documentChargesAmount || 0))
                      ).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#7A5A0B] block">Insurance Charge</span>
                    <strong className="text-[#0B1F3A] font-mono">
                      ₹{Number(loan.insuranceChargesAmount || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#7A5A0B] block">Total Charges &amp; Tax</span>
                    <strong className="text-[#0B1F3A] font-mono">
                      ₹{Number(loan.totalUpfrontDeductions || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>

                {/* Overview Profile Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Borrower & Co-Borrower Card */}
                  <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2.5">
                    <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider block text-[11px] pb-1.5 border-b border-gray-100 flex items-center gap-1.5">
                      <User size={13} className="text-[#D4AF37]" /> Borrower &amp; Co-Borrower
                    </span>

                    <div className="bg-[#F8FAFC] border border-gray-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-500 block">
                          Borrower Name
                        </span>
                        <strong className="text-xs font-extrabold text-[#0B1F3A]">
                          {loan.customerName || '—'}
                        </strong>
                      </div>
                      {loan.fatherOrSpouseName && (
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-gray-400 block">
                            S/O / W/O
                          </span>
                          <strong className="text-[11px] font-bold text-gray-700">
                            {loan.fatherOrSpouseName}
                          </strong>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div><span className="text-gray-500">Phone:</span> <strong>{loan.primaryMobile || '—'}</strong></div>
                      <div><span className="text-gray-500">DOB / Age:</span> <strong>{loan.dob} ({loan.age} yrs)</strong></div>
                      <div><span className="text-gray-500">Aadhaar:</span> <span className="font-mono">{loan.aadhaarNumber || '—'}</span></div>
                      <div><span className="text-gray-500">PAN:</span> <span className="font-mono">{loan.panNumber || '—'}</span></div>
                      <div className="col-span-2">
                        <span className="text-gray-500">Address:</span>{' '}
                        {(() => {
                          const baseAddress =
                            [loan.addressLine1, loan.addressLine2, loan.city, loan.district, loan.state]
                              .map((part) => (part || '').trim())
                              .filter(Boolean)
                              .join(', ') ||
                            loan.residentialAddress ||
                            '';
                          if (loan.pinCode && !baseAddress.includes(loan.pinCode)) {
                            return `${baseAddress ? `${baseAddress}, ` : ''}PIN: ${loan.pinCode}`;
                          }
                          return baseAddress || loan.pinCode || '—';
                        })()}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#D4AF37]/30 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px]">
                          <span className="text-gray-600 font-semibold">Co-Borrower / Guarantor:</span>{' '}
                          <strong className="font-extrabold text-[#0B1F3A]">
                            {loan.coApplicant?.fullName || '—'}
                          </strong>
                        </span>
                        {loan.coApplicant?.relationship && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#8C6808] border border-[#D4AF37]/40">
                            {loan.coApplicant.relationship}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-gray-600">
                        <span>Mobile: <strong className="font-mono text-gray-800">{loan.coApplicant?.mobileNo || '—'}</strong></span>
                        {loan.coApplicant?.panNo && (
                          <span>PAN: <strong className="font-mono text-gray-800">{loan.coApplicant.panNo}</strong></span>
                        )}
                        {loan.coApplicant?.aadhaarNo && (
                          <span>Aadhaar: <strong className="font-mono text-gray-800">{loan.coApplicant.aadhaarNo}</strong></span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Shop & Business Profile Card */}
                  <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2.5">
                    <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider block text-[11px] pb-1.5 border-b border-gray-100 flex items-center gap-1.5">
                      <Store size={13} className="text-[#D4AF37]" /> Shop &amp; Business Profile
                    </span>

                    <div className="bg-[#F8FAFC] border border-gray-200/80 rounded-xl px-3 py-2">
                      <span className="text-[10px] uppercase font-bold text-gray-500 block">
                        Business / Shop Name
                      </span>
                      <strong className="text-xs font-extrabold text-[#0B1F3A]">
                        {loan.businessName || '—'}
                      </strong>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div><span className="text-gray-500">Category:</span> <strong>{loan.businessCategory}</strong></div>
                      <div><span className="text-gray-500">Premises:</span> <strong>{loan.premisesType}</strong></div>
                      <div><span className="text-gray-500">Vintage:</span> <strong>{loan.businessVintageYears} Years</strong></div>
                      <div><span className="text-gray-500">Daily Sales:</span> <strong className="text-emerald-700">₹{loan.estimatedDailySales.toLocaleString('en-IN')}</strong></div>
                      <div className="col-span-2"><span className="text-gray-500">Shop Address:</span> {loan.shopAddress || '—'}</div>
                      {loan.gpsLocationTag && (
                        <div className="col-span-2 text-[10px] text-gray-500">GPS: {loan.gpsLocationTag}</div>
                      )}
                    </div>
                  </div>

                  {/* Loan Terms & Banking Card */}
                  <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2.5">
                    <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider block text-[11px] pb-1.5 border-b border-gray-100 flex items-center gap-1.5">
                      <DollarSign size={13} className="text-[#D4AF37]" /> Loan Terms &amp; Banking
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div><span className="text-gray-500">Frequency:</span> <strong>{loan.collectionFrequency}</strong></div>
                      <div><span className="text-gray-500">Tenure:</span> <strong>{loan.tenureUnits} {loan.collectionFrequency === 'Daily' ? 'Days' : loan.collectionFrequency === 'Weekly' ? 'Wks' : 'Mos'}</strong></div>
                      <div><span className="text-gray-500">Interest Rate:</span> <strong>{loan.interestRateAnnual}% p.a. ({loan.interestType})</strong></div>
                      <div><span className="text-gray-500">Total Repayable:</span> <strong className="font-mono text-[#0B1F3A]">₹{schedule.totalPayable.toLocaleString('en-IN')}</strong></div>
                      <div><span className="text-gray-500">Bank:</span> <strong>{loan.customerBankName || '—'}</strong></div>
                      <div><span className="text-gray-500">Account:</span> <span className="font-mono">{loan.customerBankAccountNo || '—'}</span></div>
                      <div><span className="text-gray-500">IFSC:</span> <span className="font-mono">{loan.customerBankIfsc || '—'}</span></div>
                      <div><span className="text-gray-500">Bank UTR:</span> <span className="font-mono font-bold text-blue-900">{loan.adminDisbursementUtr || 'Not Disbursed'}</span></div>
                    </div>
                  </div>

                  {/* Document Verification Card */}
                  <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2.5">
                    <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider block text-[11px] pb-1.5 border-b border-gray-100 flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-[#D4AF37]" /> Document Verification
                    </span>
                    <div className="space-y-1.5 text-[11px]">
                      {[
                        { label: '1. Applicant & Guarantor Photos', status: loan.documents?.applicantAndGuarantorPhotos?.status || 'VERIFIED' },
                        { label: '2. Personal KYC (Aadhaar & PAN)', status: loan.documents?.personalKycProofs?.status || 'VERIFIED' },
                        { label: '3. Live Shop Photo with Nameboard', status: loan.documents?.liveShopPhoto?.status || 'VERIFIED' },
                        { label: '4. Business Proof (MSME/GST/License)', status: loan.documents?.businessProof?.status || 'VERIFIED' },
                        { label: '5. Banking Proof (Statement/Passbook)', status: loan.documents?.bankingProof?.status || 'VERIFIED' },
                      ].map((doc) => (
                        <div key={doc.label} className="flex justify-between items-center gap-2">
                          <span className="text-gray-700">{doc.label}:</span>
                          {doc.status === 'REJECTED' ? (
                            <strong className="text-red-700 shrink-0">✕ Rejected</strong>
                          ) : doc.status === 'PENDING' ? (
                            <strong className="text-amber-700 shrink-0">⧗ Pending</strong>
                          ) : (
                            <strong className="text-emerald-700 shrink-0">✓ Verified</strong>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Collection Ledger (if active) */}
                {loan.collections && loan.collections.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-gray-200">
                    <span className="font-bold text-[#0B1F3A] uppercase tracking-wider block text-[11px]">
                      Recent Collection Receipts:
                    </span>
                    <div className="border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
                      {loan.collections.slice(0, 5).map((col) => (
                        <div key={col.id} className="p-2.5 flex items-center justify-between text-xs hover:bg-gray-50">
                          <div>
                            <strong className="text-[#0B1F3A]">{col.receiptNo}</strong>
                            <span className="text-gray-500 text-[10px] ml-2">
                              {col.collectionDate} • {col.collectionType}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <strong className="text-emerald-800 font-mono">₹{col.amountPaid.toLocaleString('en-IN')}</strong>
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(loan, col)}
                              className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 text-[#0B1F3A] text-[10px] font-bold"
                            >
                              Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ─── TAB 2: REPAYMENT SCHEDULE ─── */}
            {activeTab === 'schedule' && (
              <div className="space-y-4">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Principal</span>
                    <strong className="text-sm font-mono font-bold text-[#0B1F3A]">
                      ₹{schedule.totalPrincipal.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Total Interest</span>
                    <strong className="text-sm font-mono font-bold text-amber-700">
                      ₹{schedule.totalInterest.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Total Payable</span>
                    <strong className="text-sm font-mono font-bold text-[#0B1F3A]">
                      ₹{schedule.totalPayable.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Paid Installments</span>
                    <strong className="text-sm font-mono font-bold text-emerald-900">
                      {schedule.paidCount} / {schedule.rows.length}
                    </strong>
                  </div>
                  <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
                    <span className="text-[10px] uppercase font-bold text-blue-700 block">Next Due Date</span>
                    <strong className="text-sm font-mono font-bold text-[#0B1F3A]">
                      {schedule.nextDueDate || 'Settled'}
                    </strong>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600">
                    <span>Repayment Completion Progress</span>
                    <span className="font-mono font-bold text-[#0B1F3A]">
                      {schedule.rows.length > 0
                        ? Math.round((schedule.paidCount / schedule.rows.length) * 100)
                        : 0}
                      % ({schedule.overdueCount} Overdue • {schedule.upcomingCount} Upcoming)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{
                        width: `${
                          schedule.rows.length > 0
                            ? Math.round((schedule.paidCount / schedule.rows.length) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Filter Pills & Print Button */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'ALL' as const, label: `All (${schedule.rows.length})` },
                      { id: 'PAID' as const, label: `Paid (${schedule.paidCount})` },
                      { id: 'OVERDUE' as const, label: `Overdue (${schedule.overdueCount})` },
                      { id: 'UPCOMING' as const, label: `Upcoming (${schedule.upcomingCount})` },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setScheduleFilter(pill.id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                          scheduleFilter === pill.id
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenSanctionLetter(loan, 'schedule')}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Printer size={13} />
                    <span>Print Official Schedule</span>
                  </button>
                </div>

                {/* Schedule Table */}
                <div className="border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left text-[11px] border-collapse min-w-[660px]">
                      <thead className="bg-[#0B1F3A] text-white sticky top-0 z-10 text-[10px] uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 text-center">#</th>
                          <th className="py-2.5 px-3 text-center">Due Date</th>
                          <th className="py-2.5 px-3 text-right">Opening Bal</th>
                          <th className="py-2.5 px-3 text-right">Principal</th>
                          <th className="py-2.5 px-3 text-right">Interest</th>
                          <th className="py-2.5 px-3 text-right">EMI Amount</th>
                          <th className="py-2.5 px-3 text-right">Closing Bal</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredScheduleRows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-gray-400">
                              No installments match the selected filter.
                            </td>
                          </tr>
                        ) : (
                          filteredScheduleRows.map((row) => (
                            <tr key={row.installmentNo} className="hover:bg-gray-50">
                              <td className="py-2 px-3 text-center font-mono font-bold text-gray-500">
                                {row.installmentNo}
                              </td>
                              <td className="py-2 px-3 text-center font-mono text-gray-800">
                                {row.dueDate}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-gray-600">
                                ₹{row.openingPrincipal.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-gray-800">
                                ₹{row.principalComponent.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-gray-800">
                                ₹{row.interestComponent.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-[#0B1F3A]">
                                ₹{row.emiAmount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-gray-600">
                                ₹{row.closingPrincipal.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {renderInstallmentStatusBadge(row.status)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot className="bg-[#FFFBEB] border-t-2 border-[#0B1F3A] sticky bottom-0 font-bold text-[#0B1F3A]">
                        <tr>
                          <td colSpan={3} className="py-2.5 px-3">
                            TOTAL SCHEDULE ({schedule.rows.length} EMIs)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalPrincipal.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalInterest.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalPayable.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono"></td>
                          <td className="py-2.5 px-3 text-center">
                            {schedule.paidCount} Paid
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ─── TAB 3: TERMS & CONDITIONS (28 CLAUSES) ─── */}
            {activeTab === 'terms' && (
              <div className="space-y-4">
                {/* Controls Bar: Language + Clause Search + Print */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-gray-200">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="inline-flex items-center rounded-xl bg-gray-100 p-0.5 text-[11px] font-bold">
                      {[
                        { id: 'en' as const, label: 'EN' },
                        { id: 'ta' as const, label: 'தமிழ்' },
                        { id: 'bilingual' as const, label: 'EN + தமிழ்' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTermsLang(opt.id)}
                          className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                            termsLang === opt.id
                              ? 'bg-[#0B1F3A] text-white shadow-xs'
                              : 'text-gray-600 hover:text-[#0B1F3A]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="text"
                        value={termsQuery}
                        onChange={(e) => setTermsQuery(e.target.value)}
                        placeholder="Search terms & clauses..."
                        className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:border-[#D4AF37] w-48 sm:w-56"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenSanctionLetter(loan, 'terms')}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-xs self-start sm:self-auto"
                  >
                    <Printer size={13} />
                    <span>Print Official T&amp;C</span>
                  </button>
                </div>

                {/* Mandatory Business Loan Regulatory Rules */}
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] space-y-1.5 text-gray-800">
                  <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wide block">
                    Mandatory Business Loan Regulatory Covenants:
                  </span>
                  <p>
                    <strong>1. Official Printed Receipts Only:</strong> Borrowers must obtain a
                    printed Goldenleaf Collection Receipt or Advance Receipt from the CRO for every
                    installment paid.
                  </p>
                  <p>
                    <strong>2. 3-Step Pre-Closure Rule:</strong> Early loan closure requires CRO
                    initiation, Branch Manager zero-dues verification, and Admin final approval &amp;
                    NOC issuance.
                  </p>
                  <p>
                    <strong>3. Direct Bank UTR Disbursement:</strong> Net sanctioned proceeds are
                    credited solely to the borrower's verified bank account via NEFT / IMPS / RTGS.
                  </p>
                </div>

                {/* Key Charges & Delinquent Handling Charges */}
                <div className="border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-gray-50 border-b border-gray-200 font-bold text-[11px] text-[#0B1F3A]">
                    {termsLang === 'ta'
                      ? 'தவணை தவறுதல் மற்றும் கையாளுதல் கட்டண அட்டவணை'
                      : 'Key Delinquent & Legal Notice Handling Charges'}
                  </div>
                  <div className="divide-y divide-gray-100">
                    {(termsLang === 'ta'
                      ? DELINQUENT_HANDLING_CHARGES.ta
                      : DELINQUENT_HANDLING_CHARGES.en
                    ).map((item) => (
                      <div
                        key={item.rule}
                        className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                      >
                        <span className="text-gray-700">
                          <strong className="text-[#0B1F3A]">Rule {item.rule}:</strong>{' '}
                          {item.description}
                        </span>
                        <span className="font-mono font-bold text-[#0B1F3A] shrink-0">
                          {item.fee}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Searchable 28 Official Clauses */}
                <div className="space-y-2.5">
                  {filteredClauses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-2xl">
                      No clauses matched &ldquo;{termsQuery}&rdquo;.
                    </div>
                  ) : (
                    filteredClauses.map((clause) => (
                      <div
                        key={clause.number}
                        className="border border-gray-200 rounded-xl p-3 bg-white space-y-1.5"
                      >
                        <div className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                            {clause.number}
                          </span>
                          <div>
                            <h4 className="font-bold text-[#0B1F3A] text-xs">
                              {termsLang === 'ta' ? clause.titleTa : clause.titleEn}
                            </h4>
                            {termsLang === 'bilingual' && (
                              <p className="text-[10px] font-semibold text-gray-500">
                                {clause.titleTa}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="pl-7 text-[11px] leading-relaxed text-gray-700">
                          {termsLang === 'en' && <p>{clause.textEn}</p>}
                          {termsLang === 'ta' && <p>{clause.textTa}</p>}
                          {termsLang === 'bilingual' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                              <div className="md:border-r md:border-gray-200 md:pr-3">
                                <span className="text-[9px] uppercase font-bold text-gray-400 block mb-0.5">
                                  English
                                </span>
                                <p>{clause.textEn}</p>
                              </div>
                              <div>
                                <span className="text-[9px] uppercase font-bold text-gray-400 block mb-0.5">
                                  தமிழ்
                                </span>
                                <p>{clause.textTa}</p>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* IT Act 2000 Electronic Record Declarations */}
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-2.5">
                  <span className="font-bold text-[#0B1F3A] text-xs block pb-1 border-b border-gray-200">
                    {termsLang === 'ta'
                      ? 'தகவல் தொழில்நுட்பச் சட்டம் 2000 - மின்னணு பதிவு உறுதிமொழிகள்'
                      : 'Information Technology Act, 2000 Electronic Record Declarations'}
                  </span>
                  {(termsLang === 'ta'
                    ? ELECTRONIC_RECORD_DECLARATIONS.ta
                    : ELECTRONIC_RECORD_DECLARATIONS.en
                  ).map((dec) => (
                    <div key={dec.clauseNo} className="flex items-start gap-2 text-[11px] text-gray-700">
                      <span className="w-4 h-4 rounded-full bg-gray-300 text-gray-800 flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">
                        {dec.clauseNo}
                      </span>
                      <p>{dec.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ─── ACTION TOOLBAR ACCORDING TO ROLE ─── */}
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            {/* Left: Pre-Closure 3-Step Action */}
            <div className="flex items-center gap-2">
              {loan.status === 'ACTIVE_COLLECTING' && (
                <button
                  type="button"
                  onClick={() => setIsPreClosureOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={14} />
                  <span>Initiate Pre-Closure (Step 1)</span>
                </button>
              )}

              {loan.status === 'PRE_CLOSURE_REQUESTED' && !loan.preClosure?.bmZeroOutstandingConfirmed && (
                <button
                  type="button"
                  onClick={handleBmVerifyPreClosure}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CheckCircle2 size={14} />
                  <span>BM: Verify Zero Dues (Step 2)</span>
                </button>
              )}

              {loan.status === 'PRE_CLOSURE_REQUESTED' && loan.preClosure?.bmZeroOutstandingConfirmed && (
                <button
                  type="button"
                  onClick={handleAdminApprovePreClosure}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Award size={14} />
                  <span>Admin: Close Loan & Issue NOC (Step 3)</span>
                </button>
              )}
            </div>

            {/* Right: Operational Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Credit Manager Verification (Restricted to Credit Manager before CM verify; Admin can also step in) */}
              {loan.status === 'SUBMITTED_BY_CRO' && !loan.cmReviewedBy && isCM && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsReturnInputOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle size={14} />
                    <span>Return to CRO (Mistakes)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApproveCredit}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <CheckSquare size={14} />
                    <span>Approve KYC & Documents</span>
                  </button>
                </>
              )}

              {/* Status info for CRO when submitted */}
              {loan.status === 'SUBMITTED_BY_CRO' && (isCRO || isAdmin) && (
                <div className="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 font-bold text-xs flex items-center gap-1.5">
                  <Clock size={14} className="text-blue-600" />
                  <span>Submitted • Under Credit Manager Review</span>
                </div>
              )}

              {/* CRO Resubmit when Returned with Mistakes */}
              {loan.status === 'RETURNED_TO_CRO' && (isCRO || isAdmin) && (
                <button
                  type="button"
                  onClick={() => setIsResubmitOpen(true)}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs animate-pulse"
                >
                  <RefreshCw size={14} />
                  <span>Fix Mistakes & Resubmit to CM</span>
                </button>
              )}

              {/* Branch Manager Sanction */}
              {loan.status === 'SUBMITTED_BY_CRO' && loan.cmReviewedBy && isBM && (
                <button
                  type="button"
                  onClick={handleSanctionLoan}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CheckCircle2 size={14} />
                  <span>Sanction for Branch</span>
                </button>
              )}

              {/* Admin Disbursement */}
              {loan.status === 'BRANCH_VERIFIED' && isAdmin && (
                <button
                  type="button"
                  onClick={() => setIsDisburseModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <DollarSign size={14} />
                  <span>Release Bank Transfer UTR</span>
                </button>
              )}

              {/* Record Collection (When Active) */}
              {loan.status === 'ACTIVE_COLLECTING' && (isCRO || isBM || isAdmin) && (
                <button
                  type="button"
                  onClick={() => setIsCollectionOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Receipt size={14} />
                  <span>Collect Installment</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          {/* ─── RETURN TO CRO SUB-DRAWER ─── */}
          {isReturnInputOpen && (
            <div className="p-4 bg-amber-50 border-t border-amber-300 text-xs space-y-2">
              <span className="font-bold text-amber-900 block">
                Specify Reason for Returning Application to CRO:
              </span>
              <textarea
                rows={2}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="e.g. Aadhaar card back image is blurred. Retake wide shop photo with clear signboard..."
                className="w-full p-2.5 bg-white border border-amber-300 rounded-xl text-xs font-medium outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsReturnInputOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReturnToCro}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs"
                >
                  Confirm Return to CRO
                </button>
              </div>
            </div>
          )}

          {/* ─── RESUBMIT BY CRO SUB-DRAWER ─── */}
          {isResubmitOpen && (
            <div className="p-4 bg-amber-50 border-t border-amber-300 text-xs space-y-2">
              <span className="font-bold text-amber-900 block">
                Specify Corrections Made & Resubmit to Credit Manager:
              </span>
              <textarea
                rows={2}
                value={resubmitNotes}
                onChange={(e) => setResubmitNotes(e.target.value)}
                placeholder="e.g. Corrected shop address, verified Aadhaar UID, re-uploaded clear signboard photo..."
                className="w-full p-2.5 bg-white border border-amber-300 rounded-xl text-xs font-medium outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsResubmitOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleResubmitCro}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs"
                >
                  Confirm Resubmit to Credit Manager
                </button>
              </div>
            </div>
          )}

          {/* ─── DISBURSEMENT UTR SUB-DRAWER ─── */}
          {isDisburseModalOpen && (
            <div className="p-4 bg-blue-50 border-t border-blue-200 text-xs space-y-3">
              <span className="font-bold text-blue-900 block">
                Admin Bank Disbursement Execution (Net Amount: ₹{loan.netDisbursementAmount.toLocaleString('en-IN')})
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Disbursement Mode</label>
                  <select
                    value={disbursementMode}
                    onChange={(e) => setDisbursementMode(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg font-medium"
                  >
                    <option value="NEFT">NEFT (National Electronic Fund Transfer)</option>
                    <option value="IMPS">IMPS (Immediate Payment Service)</option>
                    <option value="RTGS">RTGS (Real Time Gross Settlement)</option>
                    <option value="CHEQUE">Bank Cheque / Pay Order</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Bank UTR / Transaction No *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SBIN02607149021"
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                    className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg font-mono font-bold uppercase"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDisburseModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDisburseAdmin}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs"
                >
                  Confirm Disbursement
                </button>
              </div>
            </div>
          )}

          {/* ─── COLLECTION RECEIPT SUB-DRAWER ─── */}
          {isCollectionOpen && (
            <div className="p-4 bg-emerald-50 border-t border-emerald-200 text-xs space-y-3">
              <span className="font-bold text-emerald-950 block">
                Record Installment Collection & Generate Receipt:
              </span>
              <div className="grid grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Receipt Type</label>
                  <select
                    value={collectionType}
                    onChange={(e) => setCollectionType(e.target.value as any)}
                    className="w-full px-2 py-1.5 bg-white border border-emerald-300 rounded-lg font-bold"
                  >
                    <option value="STANDARD">Standard Due Receipt</option>
                    <option value="ADVANCE">Advance Early Receipt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Installments Covered</label>
                  <input
                    type="number"
                    min="1"
                    value={installmentsCovered}
                    onChange={(e) => {
                      const count = parseEditableInt(e.target.value);
                      setInstallmentsCovered(count);
                      setCollectionAmount(count === '' ? '' : count * loan.exactEmiPerPeriod);
                    }}
                    className="w-full px-2 py-1.5 bg-white border border-emerald-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Amount Paid (₹)</label>
                  <input
                    type="number"
                    value={collectionAmount}
                    onChange={(e) => setCollectionAmount(parseEditableNumber(e.target.value))}
                    className="w-full px-2 py-1.5 bg-white border border-emerald-300 rounded-lg font-black text-emerald-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as any)}
                    className="w-full px-2 py-1.5 bg-white border border-emerald-300 rounded-lg font-medium"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI / QR</option>
                    <option value="NEFT">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCollectionOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleRecordCollection}
                  className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold text-xs shadow-xs"
                >
                  Generate & Print Official Receipt
                </button>
              </div>
            </div>
          )}

          {/* ─── PRE-CLOSURE INITIATION SUB-DRAWER ─── */}
          {isPreClosureOpen && (
            <div className="p-4 bg-red-50 border-t border-red-200 text-xs space-y-2">
              <span className="font-bold text-red-950 block">
                Step 1: Initiate Early Loan Pre-Closure Request (Pending: ₹{loan.pendingOutstandingBalance.toLocaleString('en-IN')}):
              </span>
              <textarea
                rows={2}
                value={preClosureRemarks}
                onChange={(e) => setPreClosureRemarks(e.target.value)}
                placeholder="Reason for early closure (e.g., Borrower paid remaining balance in lump-sum, moving shop)..."
                className="w-full p-2.5 bg-white border border-red-300 rounded-xl text-xs font-medium outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPreClosureOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCroInitiatePreClosure}
                  className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs"
                >
                  Submit Pre-Closure to Branch Manager
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
