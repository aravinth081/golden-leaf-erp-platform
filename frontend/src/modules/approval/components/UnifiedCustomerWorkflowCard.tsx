// ──────────────────────────────────────────────────
// Golden Leaf Finance — Unified Customer-Centric Loan Processing Card
// Expands 5-Stage Inline Verification & Approval Workflow + Audit Timeline
// ──────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import {
  Users,
  ShieldCheck,
  FileCheck,
  TrendingUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Phone,
  MapPin,
  Building,
  Calendar,
  Eye,
  Download,
  Check,
  X,
  RotateCcw,
  AlertCircle,
  AlertTriangle,
  Lock,
  Clock,
  Edit2,
  History,
  UserCheck,
  FileText,
} from 'lucide-react';
import {
  type CreditApplicant,
  type VerificationDocument,
  type WorkflowStageKey,
  type StageIndicatorTone,
  createPdfCompliantDocuments,
  computeCustomerWorkflowSummary,
  getCreditManagerRejectionDetails,
  getWorkflowStageDisplayLabel,
  resolveApplicantWorkflowStage,
} from '../../../services/creditManagerService';
import { Avatar } from '../../../components/ui/Avatar';
import { parseEditableNumber, toNumericValue } from '../../../utils/numericInput';

export interface UnifiedCustomerWorkflowCardProps {
  applicant: CreditApplicant;
  branchLabel: string;
  isExpanded: boolean;
  canAct: boolean;
  isProcessingAction?: boolean;
  defaultOpenStage?: WorkflowStageKey;
  onToggleExpand: () => void;
  onEditCustomer: (app: CreditApplicant) => void;
  onPreviewKycDoc: (
    app: CreditApplicant,
    category: 'aadhaar' | 'pan' | 'voter' | 'other',
    side?: 'front' | 'back'
  ) => void;
  onPreviewImage: (title: string, url: string, docName?: string) => void;
  onDownloadDoc: (doc: { fileName: string; fileUrl?: string; name: string }, customerName: string) => void;
  onStageCustomerAction: (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => void;
  onStageKycAction: (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => void;
  onToggleSingleDoc: (
    appId: string,
    docId: string,
    status: 'verified' | 'rejected' | 'pending',
    remarks?: string
  ) => void;
  onOpenDocRejectModal: (app: CreditApplicant, doc: VerificationDocument) => void;
  onStageDocsAction: (app: CreditApplicant, status: 'Verified' | 'Rejected', remarks: string) => void;
  onStageRecommendAction: (
    app: CreditApplicant,
    status: 'Approved' | 'Rejected',
    notes: string,
    amount: number,
    tenor: number,
    manualProposedEmi?: number
  ) => void;
  onStageFinalApprovalAction: (
    app: CreditApplicant,
    status: 'Approved' | 'Rejected',
    remarks: string,
    approvedAmount: number
  ) => void;
  onRequestCorrection: (app: CreditApplicant, stage: WorkflowStageKey, remarks: string) => void;
}

const TONE_CLASSES: Record<
  StageIndicatorTone,
  { badge: string; dot: string; node: string; border: string; label: string }
> = {
  green: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    dot: 'bg-emerald-500',
    node: 'bg-emerald-600 text-white border-emerald-600',
    border: 'border-emerald-200/90',
    label: 'text-emerald-700',
  },
  amber: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200/90',
    dot: 'bg-amber-500',
    node: 'bg-amber-500 text-white border-amber-500',
    border: 'border-amber-200/90',
    label: 'text-amber-700',
  },
  blue: {
    badge: 'bg-blue-50 text-blue-800 border-blue-200/90',
    dot: 'bg-blue-600',
    node: 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-200',
    border: 'border-blue-300/90',
    label: 'text-blue-700',
  },
  red: {
    badge: 'bg-rose-50 text-rose-800 border-rose-200/90',
    dot: 'bg-rose-600',
    node: 'bg-rose-600 text-white border-rose-600',
    border: 'border-rose-200/90',
    label: 'text-rose-700',
  },
  grey: {
    badge: 'bg-slate-100 text-slate-600 border-slate-200/90',
    dot: 'bg-slate-400',
    node: 'bg-slate-200 text-slate-600 border-slate-300',
    border: 'border-slate-200/90',
    label: 'text-slate-500',
  },
};

function maskAadhaarDisplay(val?: string): string {
  if (!val) return 'Not Submitted';
  const digits = val.replace(/\D/g, '');
  if (digits.length === 12) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
  }
  return val;
}

export const UnifiedCustomerWorkflowCard: React.FC<UnifiedCustomerWorkflowCardProps> = ({
  applicant: app,
  branchLabel,
  isExpanded,
  canAct,
  isProcessingAction = false,
  defaultOpenStage,
  onToggleExpand,
  onEditCustomer,
  onPreviewKycDoc,
  onPreviewImage,
  onDownloadDoc,
  onStageCustomerAction,
  onStageKycAction,
  onToggleSingleDoc,
  onOpenDocRejectModal,
  onStageDocsAction,
  onStageRecommendAction,
  onStageFinalApprovalAction,
  onRequestCorrection,
}) => {
  const summary = computeCustomerWorkflowSummary(app);
  const workflowStage = resolveApplicantWorkflowStage(app);
  const workflowDisplayLabel = getWorkflowStageDisplayLabel(workflowStage);
  const isCmQueueActive = canAct && workflowStage === 'PENDING_CM_VERIFICATION' && !summary.isRejected;

  const isStageApproved: Record<WorkflowStageKey, boolean> = {
    customer: app.customerVerificationStatus === 'Verified',
    kyc: app.kycStatus === 'Verified',
    docs: app.documentStatus === 'Verified',
    recommend: app.recommendationStatus === 'Approved',
    approval: app.finalApprovalStatus === 'Approved',
  };

  const canEditStage = (key: WorkflowStageKey): boolean =>
    isCmQueueActive && !isStageApproved[key] && (key !== 'approval' || summary.isAllPrecedingVerified);

  const rejectionDetails = summary.isRejected ? getCreditManagerRejectionDetails(app) : null;

  const [openStages, setOpenStages] = useState<Record<WorkflowStageKey, boolean>>({
    customer: false,
    kyc: false,
    docs: false,
    recommend: false,
    approval: false,
  });
  const [showAuditTimeline, setShowAuditTimeline] = useState(false);

  // Stage-specific inline inputs (strictly isolated per stage and synced per applicant ID)
  const [stageRemarks, setStageRemarks] = useState<Record<WorkflowStageKey, string>>(() => ({
    customer: app.customerVerificationRemarks || '',
    kyc: app.kycRemarks || '',
    docs: app.documentVerificationRemarks || '',
    recommend: app.recommendationNotes || '',
    approval: app.finalApprovalRemarks || '',
  }));
  const [recAmountInput, setRecAmountInput] = useState<number | ''>(app.recommendedAmount || app.loanAmount || '');
  const [recTenorInput, setRecTenorInput] = useState<number | ''>(app.recommendedTenor || app.tenorWeeks || '');
  const [recEmiInput, setRecEmiInput] = useState<number | ''>(app.proposedEmi || '');
  const [isRecEmiManual, setIsRecEmiManual] = useState<boolean>(Boolean(app.manualEmiOverride));
  const [finalAmountInput, setFinalAmountInput] = useState<number | ''>(
    app.finalApprovedAmount || app.recommendedAmount || app.loanAmount || ''
  );

  // Sync remarks when applicant ID or persisted per-stage remarks change (never leak Stage 5 into Stage 1)
  useEffect(() => {
    setStageRemarks({
      customer: app.customerVerificationRemarks || '',
      kyc: app.kycRemarks || '',
      docs: app.documentVerificationRemarks || '',
      recommend: app.recommendationNotes || '',
      approval: app.finalApprovalRemarks || '',
    });
  }, [
    app.id,
    app.customerVerificationRemarks,
    app.kycRemarks,
    app.documentVerificationRemarks,
    app.recommendationNotes,
    app.finalApprovalRemarks,
  ]);

  // Sync remarks/inputs when applicant updates from storage/cloud
  useEffect(() => {
    setRecAmountInput(app.recommendedAmount || app.loanAmount || '');
    setRecTenorInput(app.recommendedTenor || app.tenorWeeks || '');
    setRecEmiInput(app.proposedEmi || '');
    setIsRecEmiManual(Boolean(app.manualEmiOverride));
    setFinalAmountInput(app.finalApprovedAmount || app.recommendedAmount || app.loanAmount || '');
  }, [app.id, app.recommendedAmount, app.loanAmount, app.recommendedTenor, app.tenorWeeks, app.proposedEmi, app.manualEmiOverride, app.finalApprovedAmount]);

  // Automatically expand the next actionable stage when card opens
  useEffect(() => {
    if (!isExpanded) return;
    const targetStage: WorkflowStageKey =
      defaultOpenStage ||
      summary.nextActionableStage ||
      (summary.isRejected ? 'customer' : 'approval');
    setOpenStages({
      customer: targetStage === 'customer',
      kyc: targetStage === 'kyc',
      docs: targetStage === 'docs',
      recommend: targetStage === 'recommend',
      approval: targetStage === 'approval',
    });
  }, [isExpanded, app.id]);

  const toggleSingleStage = (key: WorkflowStageKey) => {
    setOpenStages((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Resolve synced documents with fallback URLs from applicant record
  const baseDocs =
    app.documents && app.documents.length > 0
      ? app.documents
      : createPdfCompliantDocuments(app, app.documents);
  const resolvedDocs = baseDocs.map((d) => {
    if (d.fileUrl) return d;
    const key = `${d.id} ${d.type} ${d.name}`.toLowerCase();
    const url =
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
    return url ? { ...d, fileUrl: url } : d;
  });

  // Top-level application status badge
  const appStatusDisplay: { label: string; tone: StageIndicatorTone } = summary.isRejected
    ? { label: `Rejected (${rejectionDetails?.rejectedStage || 'Verification'})`, tone: 'red' }
    : workflowStage === 'DISBURSED'
    ? { label: workflowDisplayLabel, tone: 'green' }
    : workflowStage === 'READY_FOR_DISBURSEMENT'
    ? { label: workflowDisplayLabel, tone: 'green' }
    : workflowStage === 'PENDING_ADMIN_APPROVAL'
    ? { label: workflowDisplayLabel, tone: 'blue' }
    : workflowStage === 'PENDING_BM_VERIFICATION'
    ? { label: workflowDisplayLabel, tone: 'green' }
    : workflowStage === 'RETURNED_FOR_CORRECTION'
    ? { label: 'Returned for Correction', tone: 'amber' }
    : app.returnedFromRole && app.correctionRemarks
    ? { label: `Returned by ${app.returnedFromRole.replace('_', ' ')}`, tone: 'amber' }
    : summary.verifiedCount > 0
    ? { label: 'In Progress', tone: 'blue' }
    : { label: 'Pending Review', tone: 'amber' };

  const statusStyle = TONE_CLASSES[appStatusDisplay.tone];

  // Financial capacity calculations (live from applicant record)
  const monthlyIncome = Number(app.monthlyIncome || 0);
  const monthlyExpenses = Number(app.monthlyExpenses || 0);
  const existingEmi = Number(app.existingMonthlyEmi || 0);
  const netDisposable = Math.max(0, monthlyIncome - monthlyExpenses - existingEmi);
  const eligibleAmount =
    netDisposable > 0 ? Math.min(Math.max(app.loanAmount, netDisposable * 10), Math.max(app.loanAmount * 1.5, 100000)) : app.loanAmount;
  const dtiPercent = monthlyIncome > 0 ? Math.round(((existingEmi + Number(app.proposedEmi || 0)) / monthlyIncome) * 100) : 0;

  const stagesMeta: { key: WorkflowStageKey; step: number; title: string; icon: React.ComponentType<any> }[] = [
    { key: 'customer', step: 1, title: 'Customer Verification', icon: Users },
    { key: 'kyc', step: 2, title: 'KYC Verification', icon: ShieldCheck },
    { key: 'docs', step: 3, title: 'Document Verification', icon: FileCheck },
    { key: 'recommend', step: 4, title: 'Loan Recommendation', icon: TrendingUp },
    { key: 'approval', step: 5, title: 'Customer Final Approval', icon: CheckCircle2 },
  ];

  const getRemarksValue = (k: WorkflowStageKey) => stageRemarks[k] || '';
  const setRemarksValue = (k: WorkflowStageKey, val: string) =>
    setStageRemarks((prev) => ({ ...prev, [k]: val }));

  return (
    <div
      data-customer-card={app.id}
      className={`bg-white rounded-2xl border shadow-[0_2px_10px_rgba(11,31,58,0.04)] transition-all overflow-hidden ${
        summary.isRejected
          ? 'border-rose-200/90'
          : isExpanded
          ? 'border-[#0B1F3A]/40 ring-1 ring-[#0B1F3A]/10'
          : 'border-slate-200/90 hover:border-slate-300'
      }`}
    >
      {/* ── CUSTOMER SUMMARY HEADER (CLICKABLE TO EXPAND/COLLAPSE) ── */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className={`p-4 sm:px-5 sm:py-4 cursor-pointer select-none transition-colors ${
          isExpanded ? 'bg-[#FAF8F3]/70 border-b border-slate-200/80' : 'bg-white hover:bg-slate-50/70'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left Identity */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <Avatar
              src={app.customerPhotoUrl}
              name={app.customerName}
              size="md"
              className="!w-11 !h-11 !rounded-full ring-1 ring-slate-200 shrink-0"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-bold text-[15px] sm:text-base text-[#0B1F3A] leading-tight">
                  {app.customerName}
                </h3>
                <span className="text-[11px] font-manrope tabular-nums font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80">
                  {app.customerId}
                </span>
                <span className="text-[11px] font-manrope tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200/75">
                  App ID: {app.id}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${statusStyle.badge}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusStyle.dot}`} />
                  {appStatusDisplay.label}
                </span>
              </div>

              <div className="text-xs text-slate-500 flex items-center gap-2.5 flex-wrap font-medium">
                <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                  <Building size={12} className="text-slate-400 shrink-0" />
                  {branchLabel}
                </span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 font-manrope tabular-nums text-slate-600">
                  <Phone size={12} className="text-slate-400 shrink-0" />
                  {app.phone || '—'}
                </span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <UserCheck size={12} className="text-slate-400 shrink-0" />
                  Officer: <strong className="text-[#0B1F3A]">{app.registeredBy || 'Field Officer'}</strong>
                </span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 font-manrope tabular-nums text-slate-500">
                  <Calendar size={12} className="text-slate-400 shrink-0" />
                  Applied: {app.appliedDate || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Right Progress & Expand Indicator */}
          <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
            <div className="text-left lg:text-right">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Verification Progress
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <div className="w-24 h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      summary.isRejected
                        ? 'bg-rose-500'
                        : summary.progressPercent === 100
                        ? 'bg-emerald-500'
                        : 'bg-blue-600'
                    }`}
                    style={{ width: `${summary.progressPercent}%` }}
                  />
                </div>
                <span className="font-manrope tabular-nums text-xs font-extrabold text-[#0B1F3A]">
                  {summary.progressPercent}% ({summary.verifiedCount}/5)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand();
              }}
              className="h-9 px-3 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <span>{isExpanded ? 'Hide Workflow' : 'Process Loan'}</span>
              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          </div>
        </div>

        {/* Summary Metrics Grid */}
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 bg-slate-50/80 rounded-xl border border-slate-200/80 overflow-hidden text-xs">
          <div className="px-3 py-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Loan Type &amp; Purpose
            </span>
            <strong className="text-[#0B1F3A] font-semibold truncate block mt-0.5" title={`${app.loanProduct} — ${app.loanPurpose}`}>
              {app.loanProduct || 'Group Loan'} · {app.loanPurpose || 'Business'}
            </strong>
          </div>
          <div className="px-3 py-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Requested Amount
            </span>
            <strong className="font-manrope tabular-nums text-[#0B1F3A] font-extrabold block mt-0.5">
              ₹{Number(app.loanAmount || 0).toLocaleString('en-IN')}
            </strong>
          </div>
          <div className="px-3 py-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Repayment Schedule
            </span>
            <strong className="font-manrope tabular-nums text-slate-700 font-semibold block mt-0.5 truncate">
              {app.tenorWeeks || 12} {app.repaymentFrequency || 'Weekly'} · ₹{Number(app.proposedEmi || 0).toLocaleString('en-IN')}/inst
            </strong>
          </div>
          <div className="px-3 py-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Center &amp; Group
            </span>
            <strong className="text-slate-700 font-semibold block mt-0.5 truncate">
              {app.groupName || app.centerName || 'Direct Branch'}
            </strong>
          </div>
        </div>

        {/* Mini Connected 5-Stage Progress Strip */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {stagesMeta.map((st, idx) => {
            const stState = summary.stageStates[st.key];
            const toneCls = TONE_CLASSES[stState.tone];
            return (
              <React.Fragment key={st.key}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isExpanded) onToggleExpand();
                    setOpenStages((prev) => ({ ...prev, [st.key]: true }));
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-all ${toneCls.badge}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${toneCls.dot}`} />
                  <span>
                    {st.step}. {st.title.split(' ')[0]}
                  </span>
                  <span className="opacity-75 font-normal">({stState.statusText})</span>
                </button>
                {idx < stagesMeta.length - 1 && (
                  <span className="h-[2px] w-4 bg-slate-200 shrink-0 rounded-full" aria-hidden="true" />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Rejection Notice Banner when in Rejection List */}
        {rejectionDetails && (
          <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50/80 border border-rose-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong className="text-rose-800 font-bold block">
                Rejected at {rejectionDetails.rejectedStage}
              </strong>
              <p className="text-rose-950 font-medium mt-0.5">Reason: {rejectionDetails.reason}</p>
            </div>
            <div className="text-[11px] text-rose-700 font-manrope tabular-nums shrink-0">
              {rejectionDetails.rejectedDate} · by {rejectionDetails.rejectedBy}
            </div>
          </div>
        )}

        {/* Correction / Return Notice Banner */}
        {!summary.isRejected && (app.correctionRequested || (app.returnedFromRole && app.correctionRemarks)) && (
          <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong className="text-amber-900 font-bold block">
                Returned for Correction ({app.correctionStage || 'Review'})
              </strong>
              <p className="text-amber-950 font-medium mt-0.5">{app.correctionRemarks}</p>
            </div>
            <span className="text-[11px] text-amber-700 font-manrope tabular-nums shrink-0">
              {app.correctionRequestedAt} · by {app.correctionRequestedBy || 'Reviewer'}
            </span>
          </div>
        )}
      </div>

      {/* ── EXPANDED INLINE 5-STAGE WORKFLOW + AUDIT TIMELINE ── */}
      {isExpanded && (
        <div className="p-4 sm:p-5 bg-slate-50/60 space-y-3 border-t border-slate-100">
          {/* Interactive Connected Stepper Accordion */}
          {stagesMeta.map((stage) => {
            const Icon = stage.icon;
            const state = summary.stageStates[stage.key];
            const toneCls = TONE_CLASSES[state.tone];
            const isStageOpen = Boolean(openStages[stage.key]);

            return (
              <div
                key={stage.key}
                data-stage-section={`${app.id}-${stage.key}`}
                className={`bg-white rounded-xl border transition-all overflow-hidden ${toneCls.border}`}
              >
                {/* Stage Accordion Header */}
                <button
                  type="button"
                  onClick={() => toggleSingleStage(stage.key)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg border text-xs font-extrabold flex items-center justify-center shrink-0 ${toneCls.node}`}
                    >
                      {state.tone === 'green' ? (
                        <Check size={14} />
                      ) : state.tone === 'red' ? (
                        <X size={14} />
                      ) : state.locked ? (
                        <Lock size={13} />
                      ) : (
                        stage.step
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Icon size={14} className={toneCls.label} />
                        <span className="font-display font-bold text-sm text-[#0B1F3A]">
                          Stage {stage.step} – {stage.title}
                        </span>
                        <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${toneCls.badge}`}>
                          {state.statusText}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {isStageOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                </button>

                {/* Inline Stage Body */}
                {isStageOpen && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-4 text-xs">
                    {/* ─── STAGE 1: CUSTOMER VERIFICATION ─── */}
                    {stage.key === 'customer' && (
                      <>
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Customer Profile, Address, Employment, Income &amp; Field Verification
                          </span>
                          {isCmQueueActive && app.finalApprovalStatus !== 'Approved' && (
                            <button
                              type="button"
                              disabled={isProcessingAction}
                              onClick={() => onEditCustomer(app)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Edit2 size={11} /> Edit Details
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Personal Information
                            </span>
                            <p><strong className="text-[#0B1F3A]">Name:</strong> {app.customerName}</p>
                            <p><strong className="text-[#0B1F3A]">Spouse / Father:</strong> {app.fatherOrSpouseName || '—'}</p>
                            <p><strong className="text-[#0B1F3A]">DOB / Age:</strong> {app.dob || '—'} {app.age ? `(${app.age} yrs)` : ''}</p>
                            <p><strong className="text-[#0B1F3A]">Gender / Marital:</strong> {app.gender || '—'} / {app.maritalStatus || '—'}</p>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Address &amp; Contact Details
                            </span>
                            <p><strong className="text-[#0B1F3A]">Mobile:</strong> {app.phone || '—'} {app.alternatePhone ? `/ ${app.alternatePhone}` : ''}</p>
                            <p><strong className="text-[#0B1F3A]">Address:</strong> {app.address || '—'}</p>
                            <p><strong className="text-[#0B1F3A]">City / District:</strong> {app.city || app.village || '—'}, {app.district || '—'}</p>
                            <p><strong className="text-[#0B1F3A]">State / PIN:</strong> {app.state || '—'} - {app.pincode || '—'}</p>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Employment, Business &amp; Income Details
                            </span>
                            <p><strong className="text-[#0B1F3A]">Occupation / Business:</strong> {app.occupation || '—'}</p>
                            <p><strong className="text-[#0B1F3A]">Monthly Income:</strong> ₹{monthlyIncome.toLocaleString('en-IN')}</p>
                            <p><strong className="text-[#0B1F3A]">Monthly Expenses:</strong> ₹{monthlyExpenses.toLocaleString('en-IN')}</p>
                            <p><strong className="text-[#0B1F3A]">Existing Loans / EMI:</strong> {app.existingLoans || 0} (₹{existingEmi.toLocaleString('en-IN')}/mo)</p>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div>
                            <strong className="text-[#0B1F3A]">Field Verification:</strong> Enrolled by{' '}
                            <strong>{app.registeredBy || 'Field Officer'}</strong> on {app.appliedDate || '—'} · Net Disposable Income: ₹{netDisposable.toLocaleString('en-IN')}/mo
                          </div>
                          {app.customerVerifiedBy && (
                            <span className="text-slate-600 font-semibold">
                              Last Reviewed by {app.customerVerifiedBy} ({app.customerVerifiedAt || 'Recent'})
                            </span>
                          )}
                        </div>

                        {isStageApproved.customer ? (
                          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Stage 1 Approved (Read-Only)
                              </span>
                              <span className="text-emerald-700 font-manrope tabular-nums">
                                Approved by {app.customerVerifiedBy || 'Credit Manager'} • {app.customerVerifiedAt || 'Verified'}
                              </span>
                            </div>
                            <p className="text-emerald-950">
                              <strong>Remarks:</strong> {app.customerVerificationRemarks || 'Customer profile verified.'}
                            </p>
                          </div>
                        ) : (
                          canEditStage('customer') && (
                            <div className="space-y-2.5 pt-1">
                              <textarea
                                rows={2}
                                value={getRemarksValue('customer')}
                                disabled={isProcessingAction}
                                onChange={(e) => setRemarksValue('customer', e.target.value)}
                                placeholder="Enter Customer Verification remarks / rejection or correction reason..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageCustomerAction(app, 'Verified', getRemarksValue('customer'))}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Check size={13} /> Approve Customer
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageCustomerAction(app, 'Rejected', getRemarksValue('customer'))}
                                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <X size={13} /> Reject
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onRequestCorrection(app, 'customer', getRemarksValue('customer'))}
                                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RotateCcw size={13} /> Return for Correction
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </>
                    )}

                    {/* ─── STAGE 2: KYC VERIFICATION ─── */}
                    {stage.key === 'kyc' && (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Aadhaar Verification
                            </span>
                            <p className="font-mono font-bold text-[#0B1F3A]">{maskAadhaarDisplay(app.aadhaarNumber)}</p>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => onPreviewKycDoc(app, 'aadhaar', 'front')}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={11} /> Front
                              </button>
                              <button
                                type="button"
                                onClick={() => onPreviewKycDoc(app, 'aadhaar', 'back')}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={11} /> Back
                              </button>
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              PAN Verification
                            </span>
                            <p className="font-mono font-bold text-[#0B1F3A] uppercase">{app.panNumber || 'Not Submitted'}</p>
                            {app.panNumber && (
                              <button
                                type="button"
                                onClick={() => onPreviewKycDoc(app, 'pan')}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={11} /> Preview PAN
                              </button>
                            )}
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Identity Proof (Voter / Ration / Nominee)
                            </span>
                            <p className="font-mono font-bold text-[#0B1F3A] uppercase">
                              EPIC: {app.voterId || '—'} · Ration: {app.rationCard || '—'}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              Nominee: {app.nomineeName || '—'} ({app.nomineeRelation || 'Family'})
                            </p>
                            {app.voterId && (
                              <button
                                type="button"
                                onClick={() => onPreviewKycDoc(app, 'voter')}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={11} /> Preview Voter ID
                              </button>
                            )}
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Address Proof
                            </span>
                            <p className="text-[#0B1F3A] font-semibold leading-snug">
                              {app.address || '—'}, {app.city || ''} {app.pincode ? `- ${app.pincode}` : ''}
                            </p>
                            {app.passbookUrl && (
                              <button
                                type="button"
                                onClick={() => onPreviewImage(`Address / Bank Passbook — ${app.customerName}`, app.passbookUrl!, 'Passbook')}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye size={11} /> Preview Proof
                              </button>
                            )}
                          </div>
                        </div>

                        {isStageApproved.kyc ? (
                          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Stage 2 Approved (Read-Only)
                              </span>
                              <span className="text-emerald-700 font-manrope tabular-nums">
                                Approved by {app.kycVerifiedBy || 'Credit Manager'} • {app.kycVerifiedAt || 'Verified'}
                              </span>
                            </div>
                            <p className="text-emerald-950">
                              <strong>Remarks:</strong> {app.kycRemarks || 'KYC documents validated.'}
                            </p>
                          </div>
                        ) : (
                          canEditStage('kyc') && (
                            <div className="space-y-2.5 pt-1">
                              <textarea
                                rows={2}
                                value={getRemarksValue('kyc')}
                                disabled={isProcessingAction}
                                onChange={(e) => setRemarksValue('kyc', e.target.value)}
                                placeholder="Enter KYC Verification remarks / discrepancy or correction details..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageKycAction(app, 'Verified', getRemarksValue('kyc'))}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Check size={13} /> Approve KYC
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageKycAction(app, 'Rejected', getRemarksValue('kyc'))}
                                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <X size={13} /> Reject KYC
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onRequestCorrection(app, 'kyc', getRemarksValue('kyc'))}
                                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RotateCcw size={13} /> Return for Correction
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </>
                    )}

                    {/* ─── STAGE 3: DOCUMENT VERIFICATION ─── */}
                    {stage.key === 'docs' && (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {resolvedDocs.map((doc) => {
                            const isVerified = doc.status === 'verified';
                            const isDocRejected = doc.status === 'rejected';
                            return (
                              <div
                                key={doc.id}
                                className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 ${
                                  isVerified
                                    ? 'bg-emerald-50/40 border-emerald-200'
                                    : isDocRejected
                                    ? 'bg-rose-50/40 border-rose-200'
                                    : 'bg-slate-50 border-slate-200/80'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-bold text-[#0B1F3A] truncate">{doc.name}</div>
                                    <div className="text-[10.5px] text-slate-500 font-mono truncate">
                                      {doc.fileName} · Category: {doc.type.replace(/_/g, ' ')}
                                    </div>
                                    {doc.remarks && (
                                      <p className="text-[11px] text-rose-700 font-semibold mt-1">
                                        Note: {doc.remarks}
                                      </p>
                                    )}
                                  </div>
                                  <span
                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                                      isVerified
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        : isDocRejected
                                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                                        : 'bg-amber-100 text-amber-800 border-amber-200'
                                    }`}
                                  >
                                    {doc.status}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {doc.fileUrl && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onPreviewImage(`${doc.name} — ${app.customerName}`, doc.fileUrl!, doc.name)}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[#0B1F3A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Eye size={11} /> Preview
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onDownloadDoc(doc, app.customerName)}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Download size={11} /> Download
                                      </button>
                                    </>
                                  )}
                                  {canEditStage('docs') && (
                                    <>
                                      {!isVerified && (
                                        <button
                                          type="button"
                                          disabled={isProcessingAction}
                                          onClick={() => onToggleSingleDoc(app.id, doc.id, 'verified')}
                                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                                        >
                                          <Check size={11} /> Verify
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={isProcessingAction}
                                        onClick={() => onOpenDocRejectModal(app, doc)}
                                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                                      >
                                        <X size={11} /> {isDocRejected ? 'Edit Reason' : 'Reject'}
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {isStageApproved.docs ? (
                          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Stage 3 Approved (Read-Only)
                              </span>
                              <span className="text-emerald-700 font-manrope tabular-nums">
                                Approved by {app.documentVerifiedBy || 'Credit Manager'} • {app.documentVerifiedAt || 'Verified'}
                              </span>
                            </div>
                            <p className="text-emerald-950">
                              <strong>Remarks:</strong> {app.documentVerificationRemarks || 'All required documents verified.'}
                            </p>
                          </div>
                        ) : (
                          canEditStage('docs') && (
                            <div className="space-y-2.5 pt-1">
                              <textarea
                                rows={2}
                                value={getRemarksValue('docs')}
                                disabled={isProcessingAction}
                                onChange={(e) => setRemarksValue('docs', e.target.value)}
                                placeholder="Enter overall Document Verification remarks / correction note..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageDocsAction(app, 'Verified', getRemarksValue('docs'))}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Check size={13} /> Approve All Documents
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onStageDocsAction(app, 'Rejected', getRemarksValue('docs'))}
                                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <X size={13} /> Reject Stage
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onRequestCorrection(app, 'docs', getRemarksValue('docs'))}
                                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RotateCcw size={13} /> Return for Correction
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </>
                    )}

                    {/* ─── STAGE 4: LOAN RECOMMENDATION ─── */}
                    {stage.key === 'recommend' && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Requested Loan</span>
                            <strong className="font-manrope text-sm font-extrabold text-[#0B1F3A]">
                              ₹{Number(app.loanAmount || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Eligible Loan Amount</span>
                            <strong className="font-manrope text-sm font-extrabold text-emerald-700">
                              ₹{eligibleAmount.toLocaleString('en-IN')}
                            </strong>
                          </div>
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Interest &amp; Schedule</span>
                            <strong className="font-manrope text-xs font-bold text-[#0B1F3A]">
                              {app.interestRateAnnual ?? 18}% p.a. · {app.repaymentFrequency || 'Weekly'} (₹{Number(app.proposedEmi || 0).toLocaleString('en-IN')})
                            </strong>
                          </div>
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Credit &amp; Risk Assessment</span>
                            <strong className="font-manrope text-xs font-bold text-[#0B1F3A]">
                              Score {app.creditScore || 700} · {app.riskTier || 'Medium Risk'} {dtiPercent > 0 ? `(DTI ${dtiPercent}%)` : ''}
                            </strong>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Recommended Loan Amount (₹)
                            </label>
                            <input
                              type="number"
                              value={recAmountInput}
                              disabled={!canEditStage('recommend')}
                              onChange={(e) => setRecAmountInput(parseEditableNumber(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white font-mono font-bold text-[#0B1F3A] outline-none disabled:opacity-60"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Repayment Tenure ({app.repaymentFrequency || 'Weeks'} Cycles)
                            </label>
                            <input
                              type="number"
                              value={recTenorInput}
                              disabled={!canEditStage('recommend')}
                              onChange={(e) => setRecTenorInput(parseEditableNumber(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white font-mono font-bold text-[#0B1F3A] outline-none disabled:opacity-60"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-bold text-slate-600">
                                Installment EMI (₹ / {app.repaymentFrequency || 'Week'})
                              </label>
                              {isRecEmiManual && canEditStage('recommend') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsRecEmiManual(false);
                                    setRecEmiInput(app.proposedEmi || '');
                                  }}
                                  className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                            <input
                              type="number"
                              min={0}
                              value={recEmiInput}
                              disabled={!canEditStage('recommend')}
                              onChange={(e) => {
                                setRecEmiInput(parseEditableNumber(e.target.value));
                                setIsRecEmiManual(true);
                              }}
                              placeholder={String(app.proposedEmi || '')}
                              className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/40 focus:bg-white font-mono font-bold text-emerald-800 outline-none focus:border-[#D4AF37] disabled:opacity-60"
                            />
                          </div>
                        </div>

                        {isStageApproved.recommend ? (
                          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Stage 4 Recommended (Read-Only)
                              </span>
                              <span className="text-emerald-700 font-manrope tabular-nums">
                                Approved by {app.recommendedBy || 'Credit Manager'} • {app.recommendedAt || 'Approved'}
                              </span>
                            </div>
                            <p className="text-emerald-950">
                              <strong>Remarks:</strong> {app.recommendationNotes || 'Appraisal approved.'}
                            </p>
                          </div>
                        ) : (
                          canEditStage('recommend') && (
                            <div className="space-y-2.5">
                              <textarea
                                rows={2}
                                value={getRemarksValue('recommend')}
                                disabled={isProcessingAction}
                                onChange={(e) => setRemarksValue('recommend', e.target.value)}
                                placeholder="Enter Credit Manager appraisal & loan recommendation remarks..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() =>
                                    onStageRecommendAction(
                                      app,
                                      'Approved',
                                      getRemarksValue('recommend'),
                                      toNumericValue(recAmountInput) || app.loanAmount,
                                      toNumericValue(recTenorInput) || app.tenorWeeks,
                                      isRecEmiManual && toNumericValue(recEmiInput) > 0
                                        ? toNumericValue(recEmiInput)
                                        : undefined
                                    )
                                  }
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Check size={13} /> Approve Recommendation
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() =>
                                    onStageRecommendAction(
                                      app,
                                      'Rejected',
                                      getRemarksValue('recommend'),
                                      toNumericValue(recAmountInput) || app.loanAmount,
                                      toNumericValue(recTenorInput) || app.tenorWeeks,
                                      isRecEmiManual && toNumericValue(recEmiInput) > 0
                                        ? toNumericValue(recEmiInput)
                                        : undefined
                                    )
                                  }
                                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <X size={13} /> Reject Appraisal
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onRequestCorrection(app, 'recommend', getRemarksValue('recommend'))}
                                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RotateCcw size={13} /> Return for Correction
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </>
                    )}

                    {/* ─── STAGE 5: CUSTOMER FINAL APPROVAL ─── */}
                    {stage.key === 'approval' && (
                      <>
                        {/* Verification Summary across preceding stages 1-4 */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">1. Customer Info</span>
                            <strong className="text-[#0B1F3A]">{app.customerVerificationStatus}</strong>
                            {app.customerVerifiedBy && <p className="text-[10.5px] text-slate-500">by {app.customerVerifiedBy}</p>}
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">2. KYC Proofs</span>
                            <strong className="text-[#0B1F3A]">{app.kycStatus}</strong>
                            {app.kycVerifiedBy && <p className="text-[10.5px] text-slate-500">by {app.kycVerifiedBy}</p>}
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">3. Documents</span>
                            <strong className="text-[#0B1F3A]">
                              {app.documentStatus} ({resolvedDocs.filter((d) => d.status === 'verified').length}/{resolvedDocs.length})
                            </strong>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">4. Recommendation</span>
                            <strong className="text-[#0B1F3A]">{app.recommendationStatus}</strong>
                            {app.recommendedBy && <p className="text-[10.5px] text-slate-500">by {app.recommendedBy}</p>}
                          </div>
                        </div>

                        {!summary.isAllPrecedingVerified && (
                          <div className="px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 flex items-center gap-2">
                            <Lock size={14} className="shrink-0 text-slate-500" />
                            <span>
                              <strong>Final Approval Locked:</strong> Complete Stages 1–4 above before granting Final Customer Approval.
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Final Approved Amount (₹)
                            </label>
                            <input
                              type="number"
                              value={finalAmountInput}
                              disabled={!canEditStage('approval')}
                              onChange={(e) => setFinalAmountInput(parseEditableNumber(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white font-mono font-bold text-[#0B1F3A] outline-none disabled:opacity-60"
                            />
                          </div>
                          <div className="p-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]">
                            <span className="text-[10px] font-bold uppercase text-[#8C6808] block">
                              Recommended Loan Terms
                            </span>
                            <strong className="text-xs font-bold text-[#0B1F3A] block mt-0.5">
                              ₹{Number(app.recommendedAmount || app.loanAmount).toLocaleString('en-IN')} · {app.recommendedTenor || app.tenorWeeks} {app.repaymentFrequency || 'Weekly'} · EMI ₹{Number(app.proposedEmi || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>

                        {isStageApproved.approval ? (
                          <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5 text-[11px]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Final Approval Completed ({workflowDisplayLabel}) — Read-Only
                              </span>
                              <span className="text-emerald-700 font-manrope tabular-nums">
                                Approved by {app.approvedBy || 'Credit Manager'} • {app.approvedAt || 'Approved'}
                              </span>
                            </div>
                            <p className="text-emerald-950">
                              <strong>Final Remarks:</strong> {app.finalApprovalRemarks || 'Approved and forwarded to Branch Manager.'}
                            </p>
                            {app.branchManagerApprovedAt && (
                              <p className="text-slate-700">
                                <strong>Branch Manager:</strong> {app.branchManagerApprovedBy} ({app.branchManagerApprovedAt}) — {app.branchManagerRemarks}
                              </p>
                            )}
                            {app.adminApprovedAt && (
                              <p className="text-slate-700">
                                <strong>Admin:</strong> {app.adminApprovedBy} ({app.adminApprovedAt}) — {app.adminRemarks}
                              </p>
                            )}
                            {app.disbursedAt && (
                              <p className="text-emerald-900 font-semibold">
                                <strong>Disbursed:</strong> TXN {app.disbursementTransactionId} (UTR {app.disbursementUtr}) by {app.disbursedByBm || 'Branch Manager'} • {app.disbursedAt}
                              </p>
                            )}
                          </div>
                        ) : (
                          isCmQueueActive && (
                            <div className="space-y-2.5">
                              <textarea
                                rows={2}
                                value={getRemarksValue('approval')}
                                disabled={isProcessingAction}
                                onChange={(e) => setRemarksValue('approval', e.target.value)}
                                placeholder="Enter Credit Manager final approval, rejection, or return-for-correction remarks..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isProcessingAction || !summary.isAllPrecedingVerified || summary.isRejected}
                                  onClick={() =>
                                    onStageFinalApprovalAction(
                                      app,
                                      'Approved',
                                      getRemarksValue('approval'),
                                      toNumericValue(finalAmountInput) || app.recommendedAmount || app.loanAmount
                                    )
                                  }
                                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <CheckCircle2 size={14} /> Final Approval
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() =>
                                    onStageFinalApprovalAction(
                                      app,
                                      'Rejected',
                                      getRemarksValue('approval'),
                                      toNumericValue(finalAmountInput) || app.recommendedAmount || app.loanAmount
                                    )
                                  }
                                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <X size={13} /> Reject Application
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessingAction}
                                  onClick={() => onRequestCorrection(app, 'approval', getRemarksValue('approval'))}
                                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RotateCcw size={13} /> Return for Correction
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* ── ACTIVITY & AUDIT TIMELINE ── */}
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAuditTimeline((prev) => !prev)}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer text-xs"
            >
              <span className="inline-flex items-center gap-2 font-display font-bold text-[#0B1F3A]">
                <History size={14} className="text-[#8C6808]" />
                Activity &amp; Audit Timeline ({(app.history || []).length})
              </span>
              <span className="text-slate-400">
                {showAuditTimeline ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            </button>

            {showAuditTimeline && (
              <div className="border-t border-slate-100 px-4 py-3 space-y-2.5 max-h-72 overflow-y-auto">
                {(!app.history || app.history.length === 0) ? (
                  <p className="text-xs text-slate-400 italic">No verification history recorded yet.</p>
                ) : (
                  app.history.map((entry, idx) => (
                    <div key={`${entry.date}-${idx}`} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[#0B1F3A]">{entry.stage || entry.event}</span>
                          {entry.action && (
                            <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 font-semibold text-[10.5px]">
                              {entry.action}
                            </span>
                          )}
                          {entry.previousStatus && entry.updatedStatus && (
                            <span className="text-[10.5px] font-mono text-slate-500">
                              {entry.previousStatus} → <strong className="text-[#0B1F3A]">{entry.updatedStatus}</strong>
                            </span>
                          )}
                        </div>
                        <span className="text-[10.5px] text-slate-500 font-manrope tabular-nums">
                          {entry.date} {entry.actor ? `· by ${entry.actor}` : ''}
                        </span>
                      </div>
                      <p className="text-slate-600">{entry.remarks}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
