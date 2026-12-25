// ──────────────────────────────────────────────────
// Golden Leaf Finance — Credit Manager Service & State
// Centralized Verification, KYC, Document Audit, Loan Appraisal & Approval State
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getStoredBranches } from './branchService';
import { calculateGroupLoanFees } from './groupLoanSlabService';
import {
  getBranchCollectionGroups,
  recordLoanDisbursementTransaction,
  upsertDisbursedMonitoredLoan,
  getMonitoredCustomers,
  saveMonitoredCustomers,
  type BranchCollectionGroup,
} from './monitoringDataService';
import { normalizeDefaultGroupEmi, normalizeLoanCycle, type LoanCollectionCycle } from '../utils/loanCycleRules';

export interface VerificationDocument {
  id: string;
  name: string;
  type: 'photo' | 'aadhaar' | 'pan' | 'aadhaar_front' | 'aadhaar_back' | 'nominee_photo' | 'address_proof' | string;
  fileName: string;
  fileUrl?: string;
  status: 'verified' | 'pending' | 'rejected' | 'missing';
  remarks?: string;
  verifiedAt?: string;
}

export interface CreditApplicant {
  id: string;
  customerId: string;
  customerName: string;
  fatherOrSpouseName: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  city: string;
  branchId: string;
  centerName: string;
  groupName: string;
  occupation: string;
  monthlyIncome: number;
  monthlyExpenses: number;
  existingLoans: number;
  existingMonthlyEmi: number;
  creditScore: number;
  riskTier: 'Low Risk (Prime)' | 'Medium Risk' | 'High Risk';
  
  // Requested Loan
  loanAmount: number;
  loanProduct: string;
  tenorWeeks: number;
  repaymentFrequency?: LoanCollectionCycle;
  proposedEmi: number;
  manualEmiOverride?: boolean;
  loanPurpose: string;
  interestRateAnnual?: number;
  insuranceFee?: number;
  documentFee?: number;
  totalDeductions?: number;
  netDisbursement?: number;
  totalPayable?: number;

  // Extended Customer Registration Particulars (CRO -> CM -> BM -> Admin)
  dob?: string;
  age?: string;
  gender?: string;
  maritalStatus?: string;
  district?: string;
  village?: string;
  state?: string;
  pincode?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  accountHolderName?: string;
  nomineePhone?: string;
  nomineeAadhaar?: string;
  nomineeDob?: string;
  nomineeAge?: string;
  nomineePanNumber?: string;
  nomineeVoterId?: string;
  nomineeRationCard?: string;
  registeredBy?: string;

  // Stage 1: Customer Profile Verification
  customerVerificationStatus: 'Pending' | 'Verified' | 'Rejected';
  customerVerificationRemarks?: string;
  customerVerifiedBy?: string;
  customerVerifiedAt?: string;
  history?: {
    date: string;
    event: string;
    remarks: string;
    stage?: string;
    action?: string;
    actor?: string;
    previousStatus?: string;
    updatedStatus?: string;
  }[];

  // Stage 2: KYC Details
  aadhaarNumber: string;
  panNumber?: string;
  voterId?: string;
  rationCard?: string;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineePhotoUrl?: string;
  nomineeAadhaarUrl?: string;
  nomineeAadhaarBackUrl?: string;
  nomineePanUrl?: string;
  nomineeVoterUrl?: string;
  customerPhotoUrl?: string;
  aadhaarFrontUrl?: string;
  aadhaarBackUrl?: string;
  panCardUrl?: string;
  voterIdUrl?: string;
  smartCardUrl?: string;
  passbookUrl?: string;
  otherDocUrl?: string;
  otherDocTitle?: string;
  kycStatus: 'Pending' | 'Verified' | 'Rejected';
  kycRemarks?: string;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;

  // Stage 3: Documents (Strict PDF Module 5 Digital KYC Artifacts)
  documents: VerificationDocument[];
  documentStatus: 'Pending' | 'Verified' | 'Rejected' | 'Incomplete';

  // Stage 4: Loan Recommendation
  recommendationStatus: 'Pending' | 'Approved' | 'Rejected' | 'Escalated';
  recommendationNotes?: string;
  recommendedAmount?: number;
  recommendedTenor?: number;
  recommendedBy?: string;
  recommendedAt?: string;

  // Stage 5: Credit Manager Final Customer Approval
  finalApprovalStatus: 'Pending' | 'Approved' | 'Rejected';
  finalApprovalRemarks?: string;
  approvedBy?: string;
  approvedAt?: string;
  sanctionLetterNo?: string;

  // Stage 6: Branch Manager Approval (after Credit Manager completes Stages 1-5)
  branchManagerApprovalStatus: 'Not Reached' | 'Pending' | 'Approved' | 'Rejected';
  branchManagerRemarks?: string;
  branchManagerApprovedBy?: string;
  branchManagerApprovedAt?: string;
  branchManagerBranchId?: string;

  // Stage 7: Admin Final Approval & Disbursement Transaction Release
  adminApprovalStatus?: 'Not Reached' | 'Pending' | 'Approved' | 'Rejected';
  adminApprovedBy?: string;
  adminApprovedAt?: string;
  adminRemarks?: string;
  disbursementTransactionId?: string;
  disbursementUtr?: string;
  disbursementMode?: 'NEFT' | 'IMPS' | 'RTGS' | 'Bank Transfer' | 'Cash Counter';
  disbursedAmount?: number;
  disbursedAt?: string;

  appliedDate: string;

  // Overall status & rejection/correction tracking (preserved in database for Rejection List & history)
  status?: 'Pending' | 'Approved' | 'Rejected' | 'Correction Requested';
  rejectionReason?: string;
  rejectedDate?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectedStage?: string;
  correctionRequested?: boolean;
  correctionStage?: string;
  correctionRemarks?: string;
  correctionRequestedBy?: string;
  correctionRequestedAt?: string;
  finalApprovedAmount?: number;
}

export function createPdfCompliantDocuments(app: {
  id: string;
  customerName: string;
  customerPhotoUrl?: string;
  aadhaarFrontUrl?: string;
  aadhaarBackUrl?: string;
  nomineePhotoUrl?: string;
  nomineeAadhaarUrl?: string;
  nomineeAadhaarBackUrl?: string;
  nomineePanUrl?: string;
  nomineeVoterUrl?: string;
  panCardUrl?: string;
  voterIdUrl?: string;
  smartCardUrl?: string;
  passbookUrl?: string;
  otherDocUrl?: string;
  otherDocTitle?: string;
  documentStatus?: string;
}, existingDocs?: VerificationDocument[]): VerificationDocument[] {
  const nameSlug = (app.customerName || 'customer').toLowerCase().replace(/[^a-z0-9]/g, '_');

  const isFullyVerifiedApplicant = app.documentStatus === 'Verified';

  const findExistingDoc = (docIdSuffix: string, fallbackType?: string): VerificationDocument | undefined => {
    if (!existingDocs || existingDocs.length === 0) return undefined;
    return existingDocs.find(
      (d) =>
        d.id === `${app.id}-${docIdSuffix}` ||
        d.id.endsWith(docIdSuffix) ||
        (fallbackType && d.type === fallbackType)
    );
  };

  const getDocStatus = (docIdSuffix: string, fallbackType?: string): 'verified' | 'pending' | 'rejected' => {
    if (isFullyVerifiedApplicant) return 'verified';

    const exact = findExistingDoc(docIdSuffix, fallbackType);
    if (exact && (exact.status === 'verified' || exact.status === 'rejected' || exact.status === 'pending')) {
      return exact.status;
    }

    return 'pending';
  };

  const getDocRemarks = (docIdSuffix: string, fallbackType?: string): string | undefined => {
    return findExistingDoc(docIdSuffix, fallbackType)?.remarks;
  };

  const docs: VerificationDocument[] = [
    {
      id: `${app.id}-customer-photo`,
      name: 'Customer Photo',
      type: 'photo',
      fileName: `${nameSlug}_customer_photo.jpg`,
      fileUrl: app.customerPhotoUrl || findExistingDoc('customer-photo', 'photo')?.fileUrl,
      status: getDocStatus('customer-photo', 'photo'),
      remarks: getDocRemarks('customer-photo', 'photo'),
      verifiedAt: getDocStatus('customer-photo', 'photo') === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
    },
    {
      id: `${app.id}-aadhaar-front`,
      name: 'Aadhaar Front',
      type: 'aadhaar_front',
      fileName: `${nameSlug}_aadhaar_front.jpg`,
      fileUrl: app.aadhaarFrontUrl || findExistingDoc('aadhaar-front', 'aadhaar_front')?.fileUrl,
      status: getDocStatus('aadhaar-front', 'aadhaar_front'),
      remarks: getDocRemarks('aadhaar-front', 'aadhaar_front'),
      verifiedAt: getDocStatus('aadhaar-front', 'aadhaar_front') === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
    },
    {
      id: `${app.id}-aadhaar-back`,
      name: 'Aadhaar Back',
      type: 'aadhaar_back',
      fileName: `${nameSlug}_aadhaar_back.jpg`,
      fileUrl: app.aadhaarBackUrl || findExistingDoc('aadhaar-back', 'aadhaar_back')?.fileUrl,
      status: getDocStatus('aadhaar-back', 'aadhaar_back'),
      remarks: getDocRemarks('aadhaar-back', 'aadhaar_back'),
      verifiedAt: getDocStatus('aadhaar-back', 'aadhaar_back') === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
    },
    {
      id: `${app.id}-nominee-photo`,
      name: 'Nominee Photo',
      type: 'nominee_photo',
      fileName: `${nameSlug}_nominee_photo.jpg`,
      fileUrl: app.nomineePhotoUrl || findExistingDoc('nominee-photo', 'nominee_photo')?.fileUrl,
      status: getDocStatus('nominee-photo', 'nominee_photo'),
      remarks: getDocRemarks('nominee-photo', 'nominee_photo'),
      verifiedAt: getDocStatus('nominee-photo', 'nominee_photo') === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
    },
  ];

  const optionalUploads: Array<{
    suffix: string;
    name: string;
    type: string;
    url?: string;
    fileName: string;
  }> = [
    { suffix: 'pan-card', name: 'PAN Card', type: 'pan', url: app.panCardUrl, fileName: `${nameSlug}_pan_card.jpg` },
    { suffix: 'voter-id', name: 'Voter ID', type: 'voter_id', url: app.voterIdUrl, fileName: `${nameSlug}_voter_id.jpg` },
    { suffix: 'smart-card', name: 'Smart / Ration Card', type: 'smart_card', url: app.smartCardUrl, fileName: `${nameSlug}_smart_card.jpg` },
    { suffix: 'passbook', name: 'Bank Passbook', type: 'bank_statement', url: app.passbookUrl, fileName: `${nameSlug}_passbook.jpg` },
    { suffix: 'nominee-aadhaar', name: 'Nominee Aadhaar', type: 'nominee_aadhaar', url: app.nomineeAadhaarUrl, fileName: `${nameSlug}_nominee_aadhaar.jpg` },
    { suffix: 'nominee-pan', name: 'Nominee PAN Card', type: 'nominee_pan', url: app.nomineePanUrl, fileName: `${nameSlug}_nominee_pan.jpg` },
    { suffix: 'nominee-voter', name: 'Nominee Voter ID', type: 'nominee_voter', url: app.nomineeVoterUrl, fileName: `${nameSlug}_nominee_voter.jpg` },
    {
      suffix: 'other-doc',
      name: app.otherDocTitle || 'Supporting Document',
      type: 'other',
      url: app.otherDocUrl,
      fileName: `${nameSlug}_supporting_doc.jpg`,
    },
  ];

  optionalUploads.forEach((opt) => {
    const resolvedUrl = opt.url || findExistingDoc(opt.suffix, opt.type)?.fileUrl;
    if (resolvedUrl) {
      const st = getDocStatus(opt.suffix, opt.type);
      docs.push({
        id: `${app.id}-${opt.suffix}`,
        name: opt.name,
        type: opt.type,
        fileName: opt.fileName,
        fileUrl: resolvedUrl,
        status: st,
        remarks: getDocRemarks(opt.suffix, opt.type),
        verifiedAt: st === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
      });
    }
  });

  return docs;
}

export function calculateOverallDocumentStatus(docs: VerificationDocument[]): 'Pending' | 'Verified' | 'Rejected' | 'Incomplete' {
  if (!docs || docs.length === 0) return 'Pending';
  const hasRejected = docs.some(d => d.status === 'rejected');
  if (hasRejected) return 'Rejected';
  const allVerified = docs.length > 0 && docs.every(d => d.status === 'verified');
  if (allVerified) return 'Verified';
  return 'Pending';
}

/**
 * Returns true if the application has been rejected by the Credit Manager at any stage.
 */
export function isCreditManagerRejected(app: CreditApplicant): boolean {
  return (
    app.status === 'Rejected' ||
    app.customerVerificationStatus === 'Rejected' ||
    app.kycStatus === 'Rejected' ||
    app.documentStatus === 'Rejected' ||
    app.recommendationStatus === 'Rejected' ||
    app.finalApprovalStatus === 'Rejected'
  );
}

/**
 * Resolves rejection reason, date, reviewer, and stage from either dedicated fields or stage remarks/history.
 */
export function getCreditManagerRejectionDetails(app: CreditApplicant): {
  reason: string;
  rejectedDate: string;
  rejectedBy: string;
  rejectedStage: string;
} {
  const rejectedDoc = (app.documents || []).find((d) => d.status === 'rejected');
  let stage = app.rejectedStage || '';
  let reason = app.rejectionReason || '';
  let rejectedDate = app.rejectedDate || app.rejectedAt || '';
  let rejectedBy = app.rejectedBy || '';

  if (!stage) {
    if (app.finalApprovalStatus === 'Rejected') stage = 'Customer Approval';
    else if (app.recommendationStatus === 'Rejected') stage = 'Loan Appraisal';
    else if (app.documentStatus === 'Rejected') stage = 'Document Verification';
    else if (app.kycStatus === 'Rejected') stage = 'KYC Verification';
    else if (app.customerVerificationStatus === 'Rejected') stage = 'Customer Verification';
    else stage = 'Credit Manager Review';
  }

  if (!reason) {
    if (app.finalApprovalStatus === 'Rejected' && app.finalApprovalRemarks) reason = app.finalApprovalRemarks;
    else if (app.recommendationStatus === 'Rejected' && app.recommendationNotes) reason = app.recommendationNotes;
    else if (rejectedDoc?.remarks) reason = rejectedDoc.remarks;
    else if (app.kycStatus === 'Rejected' && app.kycRemarks) reason = app.kycRemarks;
    else if (app.customerVerificationStatus === 'Rejected' && app.customerVerificationRemarks) reason = app.customerVerificationRemarks;
    else {
      const hist = (app.history || []).find(
        (h) => /reject|discrepancy/i.test(h.event || '') || /reject/i.test(h.remarks || '')
      );
      reason = hist?.remarks || 'Rejected during Credit Manager verification';
    }
  }

  if (!rejectedDate) {
    if (app.finalApprovalStatus === 'Rejected' && app.approvedAt) rejectedDate = app.approvedAt;
    else if (app.recommendationStatus === 'Rejected' && app.recommendedAt) rejectedDate = app.recommendedAt;
    else if (app.kycStatus === 'Rejected' && app.kycVerifiedAt) rejectedDate = app.kycVerifiedAt;
    else if (app.customerVerificationStatus === 'Rejected' && app.customerVerifiedAt) rejectedDate = app.customerVerifiedAt;
    else {
      const hist = (app.history || []).find((h) => /reject|discrepancy/i.test(h.event || ''));
      rejectedDate = hist?.date || app.appliedDate || '—';
    }
  }

  if (!rejectedBy) {
    if (app.finalApprovalStatus === 'Rejected' && app.approvedBy) rejectedBy = app.approvedBy;
    else if (app.recommendationStatus === 'Rejected' && app.recommendedBy) rejectedBy = app.recommendedBy;
    else if (app.kycStatus === 'Rejected' && app.kycVerifiedBy) rejectedBy = app.kycVerifiedBy;
    else if (app.customerVerificationStatus === 'Rejected' && app.customerVerifiedBy) rejectedBy = app.customerVerifiedBy;
    else rejectedBy = 'Credit Manager';
  }

  return { reason, rejectedDate, rejectedBy, rejectedStage: stage };
}

export type WorkflowStageKey = 'customer' | 'kyc' | 'docs' | 'recommend' | 'approval';
export type StageIndicatorTone = 'green' | 'amber' | 'blue' | 'red' | 'grey';

export interface CustomerWorkflowSummary {
  verifiedCount: number;
  totalStages: number;
  progressPercent: number;
  isAllPrecedingVerified: boolean;
  isRejected: boolean;
  isCompleted: boolean;
  nextActionableStage: WorkflowStageKey | null;
  stageStates: Record<
    WorkflowStageKey,
    {
      statusText: string;
      tone: StageIndicatorTone;
      locked: boolean;
    }
  >;
}

/**
 * Computes consistent 5-stage progress, indicator tones, lock state, and next actionable stage.
 */
export function computeCustomerWorkflowSummary(app: CreditApplicant): CustomerWorkflowSummary {
  const s1Done = app.customerVerificationStatus === 'Verified';
  const s2Done = app.kycStatus === 'Verified';
  const s3Done = app.documentStatus === 'Verified';
  const s4Done = app.recommendationStatus === 'Approved';
  const s5Done = app.finalApprovalStatus === 'Approved';

  const s1Rej = app.customerVerificationStatus === 'Rejected';
  const s2Rej = app.kycStatus === 'Rejected';
  const s3Rej = app.documentStatus === 'Rejected';
  const s4Rej = app.recommendationStatus === 'Rejected';
  const s5Rej = app.finalApprovalStatus === 'Rejected';

  const isRejected = isCreditManagerRejected(app);
  const verifiedCount = [s1Done, s2Done, s3Done, s4Done, s5Done].filter(Boolean).length;
  const progressPercent = Math.round((verifiedCount / 5) * 100);
  const isAllPrecedingVerified = s1Done && s2Done && s3Done && s4Done;

  let nextActionableStage: WorkflowStageKey | null = null;
  if (!isRejected && !s5Done) {
    if (!s1Done) nextActionableStage = 'customer';
    else if (!s2Done) nextActionableStage = 'kyc';
    else if (!s3Done) nextActionableStage = 'docs';
    else if (!s4Done) nextActionableStage = 'recommend';
    else nextActionableStage = 'approval';
  }

  const resolveTone = (
    key: WorkflowStageKey,
    done: boolean,
    rej: boolean,
    locked: boolean
  ): StageIndicatorTone => {
    if (rej) return 'red';
    if (done) return 'green';
    if (locked) return 'grey';
    if (nextActionableStage === key) return 'blue';
    return 'amber';
  };

  const s5Locked = !isAllPrecedingVerified && !s5Rej && !s5Done;

  return {
    verifiedCount,
    totalStages: 5,
    progressPercent,
    isAllPrecedingVerified,
    isRejected,
    isCompleted: s5Done,
    nextActionableStage,
    stageStates: {
      customer: {
        statusText: s1Rej
          ? 'Rejected'
          : s1Done
          ? 'Verified'
          : app.correctionRequested && app.correctionStage === 'Customer Verification'
          ? 'Correction Requested'
          : nextActionableStage === 'customer'
          ? 'In Progress'
          : 'Pending Review',
        tone: resolveTone('customer', s1Done, s1Rej, false),
        locked: false,
      },
      kyc: {
        statusText: s2Rej
          ? 'Rejected'
          : s2Done
          ? 'Verified'
          : app.correctionRequested && app.correctionStage === 'KYC Verification'
          ? 'Correction Requested'
          : nextActionableStage === 'kyc'
          ? 'In Progress'
          : 'Pending Review',
        tone: resolveTone('kyc', s2Done, s2Rej, false),
        locked: false,
      },
      docs: {
        statusText: s3Rej
          ? 'Rejected'
          : s3Done
          ? 'Verified'
          : app.correctionRequested && app.correctionStage === 'Document Verification'
          ? 'Correction Requested'
          : nextActionableStage === 'docs'
          ? 'In Progress'
          : 'Pending Review',
        tone: resolveTone('docs', s3Done, s3Rej, false),
        locked: false,
      },
      recommend: {
        statusText: s4Rej
          ? 'Rejected'
          : s4Done
          ? 'Recommended'
          : app.correctionRequested && app.correctionStage === 'Loan Recommendation'
          ? 'Correction Requested'
          : nextActionableStage === 'recommend'
          ? 'In Progress'
          : 'Pending Review',
        tone: resolveTone('recommend', s4Done, s4Rej, false),
        locked: false,
      },
      approval: {
        statusText: s5Rej
          ? 'Rejected'
          : s5Done
          ? 'Approved'
          : s5Locked
          ? 'Locked / Pending Stages 1-4'
          : app.correctionRequested && app.correctionStage === 'Customer Approval'
          ? 'Correction Requested'
          : 'Ready for Final Approval',
        tone: resolveTone('approval', s5Done, s5Rej, s5Locked),
        locked: s5Locked,
      },
    },
  };
}

export function normalizeBranchId(id?: string | null): string {
  if (!id) return '';
  const lower = id.toLowerCase().trim();
  if (lower === 'all') return 'all';
  if (lower === 'b1' || lower === 'br-01' || lower === 'gl-br-001') return 'BR-01';
  if (lower === 'b2' || lower === 'br-02' || lower === 'gl-br-002') return 'BR-02';
  if (lower === 'b3' || lower === 'br-03' || lower === 'gl-br-003') return 'BR-03';
  if (lower === 'b4' || lower === 'br-04' || lower === 'gl-br-004') return 'BR-04';
  if (lower === 'b5' || lower === 'br-05' || lower === 'gl-br-005') return 'BR-05';
  return id;
}

/**
 * Robustly matches branch IDs, codes, names across all dynamically generated branches
 * (e.g. 'BR-6805' <-> 'GL-BR-002' <-> 'GOBI MAIN BRANCH', or 'b1' <-> 'BR-01')
 * without false substring collisions between distinct branches (e.g. 'Main Branch' vs 'GOBI MAIN BRANCH').
 */
export function matchBranchId(filterBranchId?: string | null, appBranchId?: string | null): boolean {
  if (!filterBranchId || filterBranchId === 'all') return true;
  if (!appBranchId) return false;

  const f = filterBranchId.trim().toLowerCase();
  const a = appBranchId.trim().toLowerCase();
  if (f === a) return true;

  // Normalized standard IDs
  const normF = normalizeBranchId(filterBranchId).toLowerCase();
  const normA = normalizeBranchId(appBranchId).toLowerCase();
  if (normF && normA && normF === normA) return true;

  // Dynamic system branches lookup (exact token matching per branch to prevent substring collisions)
  try {
    const branches = getStoredBranches();
    const resolveExactBranch = (raw: string, norm: string) =>
      branches.find((b) => {
        const bId = b.id.trim().toLowerCase();
        const bCode = (b.code || '').trim().toLowerCase();
        const bName = b.name.trim().toLowerCase();
        const bNormId = normalizeBranchId(b.id).toLowerCase();
        const bNormCode = normalizeBranchId(b.code).toLowerCase();
        return (
          bId === raw ||
          (bCode && bCode === raw) ||
          bName === raw ||
          (bNormId && bNormId === norm) ||
          (bNormCode && bNormCode === norm)
        );
      });

    const branchF = resolveExactBranch(f, normF);
    const branchA = resolveExactBranch(a, normA);

    if (branchF && branchA) {
      return branchF.id === branchA.id;
    }

    const matchesSingleBranch = (branch: ReturnType<typeof resolveExactBranch>, raw: string, norm: string) => {
      if (!branch) return false;
      const bId = branch.id.trim().toLowerCase();
      const bCode = (branch.code || '').trim().toLowerCase();
      const bName = branch.name.trim().toLowerCase();
      if (raw === bId || (bCode && raw === bCode) || raw === bName) return true;
      if (norm && (norm === normalizeBranchId(branch.id).toLowerCase() || (bCode && norm === normalizeBranchId(bCode).toLowerCase()))) {
        return true;
      }
      // Explicit city aliases only for canonical BR-01 / BR-6805
      if (bId === 'br-01' && (raw === 'main branch' || raw === 'main branch (chennai)' || raw === 'anna nagar')) {
        return true;
      }
      if (bId === 'br-6805' && (raw === 'gobi' || raw === 'gobichettipalayam' || raw === 'gobi main branch')) {
        return true;
      }
      return false;
    };

    if (branchF && matchesSingleBranch(branchF, a, normA)) return true;
    if (branchA && matchesSingleBranch(branchA, f, normF)) return true;
  } catch {
    // Ignore lookup errors
  }

  return false;
}

const STORAGE_KEY = 'glf_credit_manager_applicants_v5';

export const DEFAULT_APPLICANTS: CreditApplicant[] = [
  {
    id: 'APP-2024-001',
    customerId: 'GLF-C-21975',
    customerName: 'DEVI',
    fatherOrSpouseName: 'RAMASAMY',
    phone: '6380755445',
    address: 'D NO 248 KOTTUPULLAMPALAYAM',
    city: 'Chennai',
    branchId: 'BR-01',
    centerName: 'Center 01 - Anna Nagar',
    groupName: 'GRP-002 (ANNAMALAIYAR SHG)',
    occupation: 'Retail Shop',
    monthlyIncome: 25000,
    monthlyExpenses: 12000,
    existingLoans: 0,
    existingMonthlyEmi: 0,
    creditScore: 720,
    riskTier: 'Low Risk (Prime)',
    loanAmount: 25000,
    loanProduct: 'Weekly Micro-Loan (JLG)',
    tenorWeeks: 25,
    proposedEmi: 1250,
    loanPurpose: 'Livestock / Business expansion',
    customerVerificationStatus: 'Pending',
    aadhaarNumber: '789456123012',
    panNumber: 'ABCDE1234F',
    customerPhotoUrl: '',
    aadhaarFrontUrl: '',
    panCardUrl: '',
    kycStatus: 'Pending',
    documentStatus: 'Pending',
    recommendationStatus: 'Pending',
    finalApprovalStatus: 'Pending',
    branchManagerApprovalStatus: 'Not Reached',
    appliedDate: '23-11-2026',
    documents: [
      { id: 'd1', name: 'Applicant Photo', type: 'photo', fileName: 'photo.jpg', status: 'verified' },
      { id: 'd2', name: 'Aadhaar Card Front', type: 'aadhaar_front', fileName: 'aadhaar_front.jpg', status: 'verified' },
      { id: 'd3', name: 'Aadhaar Card Back', type: 'aadhaar_back', fileName: 'aadhaar_back.jpg', status: 'verified' },
      { id: 'd4', name: 'PAN Card', type: 'pan', fileName: 'pan.jpg', status: 'verified' },
    ],
    history: [
      {
        date: '23/11/2026',
        event: 'Customer Registration Completed',
        remarks: 'Enrolled via Customer Relationship Officer (CRO) - Saravanan',
      },
    ],
  },
  {
    id: 'APP-2024-003',
    customerId: 'GLF-C-37716',
    customerName: 'GOMATHY',
    fatherOrSpouseName: 'MURUGESAN',
    phone: '9944890549',
    address: '15 BHAG',
    city: 'Chennai',
    branchId: 'BR-01',
    centerName: 'Main Center',
    groupName: 'GRP-001 (DAVE HOUSE)',
    occupation: 'Small Enterprise',
    monthlyIncome: 30000,
    monthlyExpenses: 14000,
    existingLoans: 0,
    existingMonthlyEmi: 0,
    creditScore: 740,
    riskTier: 'Low Risk (Prime)',
    loanAmount: 35000,
    loanProduct: 'Weekly Micro-Loan (JLG)',
    tenorWeeks: 25,
    proposedEmi: 1750,
    loanPurpose: 'Textile stock purchase',
    customerVerificationStatus: 'Pending',
    aadhaarNumber: '987654321098',
    panNumber: 'FGHIJ5678K',
    kycStatus: 'Pending',
    documentStatus: 'Pending',
    recommendationStatus: 'Pending',
    finalApprovalStatus: 'Pending',
    branchManagerApprovalStatus: 'Not Reached',
    appliedDate: '23-11-2026',
    documents: [
      { id: 'd1', name: 'Applicant Photo', type: 'photo', fileName: 'photo.jpg', status: 'verified' },
      { id: 'd2', name: 'Aadhaar Card Front', type: 'aadhaar_front', fileName: 'aadhaar_front.jpg', status: 'verified' },
      { id: 'd3', name: 'Aadhaar Card Back', type: 'aadhaar_back', fileName: 'aadhaar_back.jpg', status: 'verified' },
      { id: 'd4', name: 'PAN Card', type: 'pan', fileName: 'pan.jpg', status: 'verified' },
    ],
    history: [
      {
        date: '23/11/2026',
        event: 'Customer Registration Completed',
        remarks: 'Enrolled via Customer Relationship Officer (CRO) - Saravanan',
      },
    ],
  },
  {
    id: 'APP-2024-011',
    customerId: 'GLF-C-71893',
    customerName: 'MAILAVATHI',
    fatherOrSpouseName: 'SELVAM',
    phone: '9362011433',
    address: 'NO 1 PERUMAL KOVIL STREET, KUGALUR',
    city: 'Chennai',
    branchId: 'BR-01',
    centerName: 'Main Center',
    groupName: 'GRP-002 (ANNAMALAIYAR SHG)',
    occupation: 'Tailoring / Garments',
    monthlyIncome: 28000,
    monthlyExpenses: 13000,
    existingLoans: 0,
    existingMonthlyEmi: 0,
    creditScore: 710,
    riskTier: 'Low Risk (Prime)',
    loanAmount: 25000,
    loanProduct: 'Weekly Micro-Loan (JLG)',
    tenorWeeks: 25,
    proposedEmi: 1250,
    loanPurpose: 'Sewing machinery & materials',
    customerVerificationStatus: 'Pending',
    aadhaarNumber: '891234567890',
    panNumber: 'KLMNO9012P',
    kycStatus: 'Pending',
    documentStatus: 'Pending',
    recommendationStatus: 'Pending',
    finalApprovalStatus: 'Pending',
    branchManagerApprovalStatus: 'Not Reached',
    appliedDate: '23-11-2026',
    documents: [
      { id: 'd1', name: 'Applicant Photo', type: 'photo', fileName: 'photo.jpg', status: 'verified' },
      { id: 'd2', name: 'Aadhaar Card Front', type: 'aadhaar_front', fileName: 'aadhaar_front.jpg', status: 'verified' },
      { id: 'd3', name: 'Aadhaar Card Back', type: 'aadhaar_back', fileName: 'aadhaar_back.jpg', status: 'verified' },
      { id: 'd4', name: 'PAN Card', type: 'pan', fileName: 'pan.jpg', status: 'verified' },
    ],
    history: [
      {
        date: '23/11/2026',
        event: 'Customer Registration Completed',
        remarks: 'Enrolled via Customer Relationship Officer (CRO) - Saravanan',
      },
    ],
  },
  {
    id: 'APP-2024-020',
    customerId: 'GLF-BL-2026-0003',
    customerName: 'manikandan',
    fatherOrSpouseName: 'SAGADEVAN',
    phone: '7887756452',
    alternatePhone: '8768465456',
    address: '15 ERODE MAIN ROAD KAVINDAPADI, 638116',
    city: 'GOBI MAIN BRANCH',
    branchId: 'BR-6805',
    centerName: 'Business Loan Division',
    groupName: 'velan grocery (Retail / Kirana Shop)',
    occupation: 'Retail / Kirana Shop',
    monthlyIncome: 50000,
    monthlyExpenses: 20000,
    existingLoans: 0,
    existingMonthlyEmi: 0,
    creditScore: 735,
    riskTier: 'Low Risk (Prime)',
    loanAmount: 25000,
    loanProduct: 'Business Loan (Daily)',
    tenorWeeks: 14,
    proposedEmi: 275,
    loanPurpose: 'velan grocery - Owned Shop',
    customerVerificationStatus: 'Pending',
    aadhaarNumber: '789786789679',
    panNumber: 'GGZPK7845F',
    kycStatus: 'Pending',
    documentStatus: 'Pending',
    recommendationStatus: 'Pending',
    finalApprovalStatus: 'Pending',
    branchManagerApprovalStatus: 'Not Reached',
    appliedDate: '23-11-2026',
    documents: [
      { id: 'DOC-1', name: 'Applicant & Guarantor Photos', type: 'photo', fileName: 'applicant_photos.jpg', status: 'verified' },
      { id: 'DOC-2', name: 'Personal KYC Proofs (Aadhaar & PAN)', type: 'aadhaar', fileName: 'personal_kyc.pdf', status: 'verified' },
      { id: 'DOC-3', name: 'Mandatory Live Shop Photo with Owner', type: 'address_proof', fileName: 'shop_photo.jpg', status: 'verified' },
      { id: 'DOC-4', name: 'Business Proof (MSME/GST/License)', type: 'business_proof', fileName: 'business_proof.pdf', status: 'verified' },
      { id: 'DOC-5', name: 'Banking Proof (Passbook/Statement)', type: 'bank_statement', fileName: 'bank_proof.pdf', status: 'verified' },
    ],
    history: [
      {
        date: '23/11/2026',
        event: 'Business Loan Application Submitted',
        remarks: 'Submitted by SARAVANAN (GLF007) - ₹25,000',
      },
    ],
  },
];

class CreditManagerService {
  private applicants: CreditApplicant[] = [];

  constructor() {
    this.loadState();
    this.initRealtimeSync();
  }

  private initRealtimeSync() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY) {
          this.reloadFromStorage();
        }
      });
    }

    if (isSupabaseConfigured() && supabase) {
      try {
        supabase
          .channel('glf_credit_applicants_realtime')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'documents', filter: 'collection=eq.credit_applicants' },
            () => {
              void this.syncFromSupabase();
            }
          )
          .subscribe();
      } catch (e) {
        console.warn('[Supabase] Credit applicants realtime channel unavailable:', e);
      }
    }
  }

  public async syncFromSupabase(): Promise<void> {
    if (!isSupabaseConfigured() || !supabase) return;
    try {
      const { data: rows, error } = await supabase
        .from('documents')
        .select('data')
        .eq('collection', 'credit_applicants')
        .eq('is_deleted', false);
      if (!error && Array.isArray(rows) && rows.length > 0) {
        const cloudApplicants: CreditApplicant[] = rows.map((r: any) => r.data).filter(Boolean);
        // Merge with existing local entries so brand-new local submissions are never lost
        const merged = this.deduplicateApplicants([...this.applicants, ...cloudApplicants]);
        this.applicants = merged;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(this.applicants));
        } catch {}
        this.notifyListeners();
      }
    } catch (e: unknown) {
      console.warn('[Supabase] Failed to fetch credit applicants:', e);
    }
  }

  private loadState() {
    if (typeof window !== 'undefined') {
      window.addEventListener('glf-collection-groups-updated', () => {
        this.notifyListeners();
      });
    }
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed: CreditApplicant[] = JSON.parse(data);
        this.applicants = Array.isArray(parsed) && parsed.length > 0 ? this.deduplicateApplicants(parsed) : [...DEFAULT_APPLICANTS];
      } else {
        this.applicants = [...DEFAULT_APPLICANTS];
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.applicants));
      } catch {}
    } catch {
      this.applicants = [...DEFAULT_APPLICANTS];
    }

    void this.syncFromSupabase();
  }

  // Ensures strict 1 customer = 1 applicant entry
  public deduplicateApplicants(applicants: CreditApplicant[]): CreditApplicant[] {
    const seenCustIds = new Set<string>();
    const seenAadhaar = new Set<string>();
    const deduplicated: CreditApplicant[] = [];

    for (const app of applicants) {
      const cId = (app.customerId || '').trim().toUpperCase();
      const aId = app.aadhaarNumber ? app.aadhaarNumber.replace(/\D/g, '') : '';

      // Skip duplicate customerId
      if (cId && seenCustIds.has(cId)) {
        continue;
      }
      // Skip duplicate 12-digit Aadhaar UID
      if (aId && aId.length === 12 && seenAadhaar.has(aId)) {
        continue;
      }

      if (cId) seenCustIds.add(cId);
      if (aId && aId.length === 12) seenAadhaar.add(aId);
      deduplicated.push(app);
    }

    return deduplicated;
  }

  private listeners: Set<() => void> = new Set();

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error('Error in credit manager listener', e);
      }
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_credit_manager_updated'));
    }
  }

  public reloadFromStorage() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        this.applicants = Array.isArray(parsed) ? this.deduplicateApplicants(parsed) : [];
        this.notifyListeners();
      }
    } catch (e) {
      console.warn('Failed to reload from storage', e);
    }
  }

  private async saveState() {
    this.applicants = this.deduplicateApplicants(this.applicants);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.applicants));
      this.notifyListeners();
    } catch (e) {
      console.warn('Failed to save credit applicants to localStorage', e);
    }

    if (isSupabaseConfigured() && supabase && this.applicants.length > 0) {
      try {
        const upsertRows = this.applicants.map((app) => ({
          collection: 'credit_applicants',
          id: app.id,
          data: app,
          is_deleted: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        const { error } = await supabase.from('documents').upsert(upsertRows);
        if (error) {
          console.warn('[Supabase] Credit applicant save error:', error.message);
        }
      } catch (err) {
        console.warn('[Supabase] Credit applicant save network error:', err);
      }
    }
  }

  private resolveApplicantWithBmGroupPlan(
    app: CreditApplicant,
    cachedGroups?: BranchCollectionGroup[]
  ): CreditApplicant {
    try {
      const activeAmount = Number(app.recommendedAmount || app.loanAmount || 0);
      const activeTenor = Number(app.recommendedTenor || app.tenorWeeks || 0);
      const normalizedEmi = normalizeDefaultGroupEmi(app.proposedEmi, {
        manualOverride: app.manualEmiOverride,
      });
      const fallbackTotalPayable =
        normalizedEmi !== Number(app.proposedEmi || 0)
          ? normalizedEmi * Math.max(1, activeTenor || 18)
          : app.totalPayable;

      if (app.manualEmiOverride) {
        return {
          ...app,
          proposedEmi: normalizedEmi,
          totalPayable: fallbackTotalPayable,
        };
      }

      const baseApp: CreditApplicant =
        normalizedEmi !== Number(app.proposedEmi || 0)
          ? {
              ...app,
              proposedEmi: normalizedEmi,
              totalPayable: fallbackTotalPayable,
              ...(activeAmount > 0 && fallbackTotalPayable
                ? { totalInterest: Math.max(0, fallbackTotalPayable - activeAmount) }
                : {}),
            }
          : app;

      const groups = cachedGroups ?? getBranchCollectionGroups(app.branchId || null);
      if (!Array.isArray(groups) || groups.length === 0) return baseApp;

      const candidates = [app.groupName, app.centerName]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      if (candidates.length === 0) return baseApp;

      const extractedCodes = candidates
        .map((c) => {
          const m = /\b(GRP-[A-Z0-9]+|CTR-[A-Z0-9]+)\b/i.exec(c);
          return m ? m[1].toLowerCase() : '';
        })
        .filter(Boolean);

      const strippedNames = candidates
        .map((c) =>
          c
            .replace(/\b(GRP-[A-Z0-9]+|CTR-[A-Z0-9]+)\b/i, '')
            .replace(/^[\s\-—:(]+/, '')
            .replace(/[\s)]+$/, '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean);

      const matchedGroup = groups.find((g) => {
        if (!g || !g.id) return false;
        if (g.branchId && app.branchId && !matchBranchId(app.branchId, g.branchId)) {
          return false;
        }
        const gId = g.id.trim().toLowerCase();
        const gName = (g.name || '').trim().toLowerCase();
        if (extractedCodes.includes(gId)) return true;
        return candidates.some((c) => {
          const cl = c.toLowerCase();
          return cl === gId || cl === gName || cl === `${gId} (${gName})` || cl === `${gId} - ${gName}`;
        }) || (gName && strippedNames.includes(gName));
      });

      if (!matchedGroup) return baseApp;

      const rawBmInstallment = Number(matchedGroup.installmentAmount || 0);
      if (rawBmInstallment <= 0) return baseApp;

      const bmInstallment = normalizeDefaultGroupEmi(rawBmInstallment, {
        manualOverride: matchedGroup.manualEmiOverride,
      });

      const matchesGroupPrincipal =
        !matchedGroup.loanAmount ||
        activeAmount === 0 ||
        Number(matchedGroup.loanAmount) === activeAmount;
      const matchesGroupTenor =
        !matchedGroup.tenorWeeks ||
        activeTenor === 0 ||
        Number(matchedGroup.tenorWeeks) === activeTenor;

      if (!matchesGroupPrincipal || !matchesGroupTenor) return baseApp;

      const syncedEmi = Math.round(bmInstallment);
      const bmTotal = Number(matchedGroup.totalPayable || 0);
      const syncedTotalPayable =
        bmTotal > 0 && matchesGroupTenor && bmInstallment === rawBmInstallment
          ? Math.round(bmTotal)
          : syncedEmi * Math.max(1, activeTenor || Number(matchedGroup.tenorWeeks) || 25);

      return {
        ...baseApp,
        proposedEmi: syncedEmi,
        totalPayable: syncedTotalPayable,
      };
    } catch {
      return app;
    }
  }

  public getApplicants(): CreditApplicant[] {
    const groups = getBranchCollectionGroups(null);
    return this.deduplicateApplicants([...this.applicants]).map((app) =>
      this.resolveApplicantWithBmGroupPlan(app, groups)
    );
  }

  public getApplicantById(id: string): CreditApplicant | undefined {
    const found = this.applicants.find(a => a.id === id || a.customerId === id);
    return found ? this.resolveApplicantWithBmGroupPlan(found) : undefined;
  }

  // 1. Update Customer Verification
  public updateCustomerVerification(
    id: string,
    status: 'Pending' | 'Verified' | 'Rejected',
    remarks: string,
    managerName = 'Credit Manager'
  ): CreditApplicant {
    const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
    const nowStamp = new Date().toLocaleString();
    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        const previousStatus = app.customerVerificationStatus || 'Pending';
        const historyEntry = {
          date: nowStamp,
          event: status === 'Verified' ? 'Customer Profile Verification' : status === 'Rejected' ? 'Customer Profile Rejected' : 'Customer Verification Reset',
          remarks: remarks || (status === 'Verified' ? `Verified by ${managerName}` : `Rejected by ${managerName}`),
          stage: 'Customer Verification',
          action: status,
          actor: managerName,
          previousStatus,
          updatedStatus: status,
        };
        const existingHistory = app.history || [];
        const resetDownstream =
          status !== 'Verified'
            ? {
                finalApprovalStatus: status === 'Rejected' ? app.finalApprovalStatus : ('Pending' as const),
                branchManagerApprovalStatus: 'Not Reached' as const,
              }
            : {};

        return {
          ...app,
          customerVerificationStatus: status,
          customerVerificationRemarks: remarks,
          customerVerifiedBy: managerName,
          customerVerifiedAt: nowStamp,
          ...resetDownstream,
          ...(status === 'Verified' && app.correctionStage === 'Customer Verification'
            ? { correctionRequested: false, correctionStage: undefined, correctionRemarks: undefined }
            : {}),
          ...(status === 'Rejected'
            ? {
                status: 'Rejected' as const,
                rejectionReason: remarks || `Customer verification rejected by ${managerName}`,
                rejectedDate: nowDate,
                rejectedAt: nowStamp,
                rejectedBy: managerName,
                rejectedStage: 'Customer Verification',
              }
            : app.rejectedStage === 'Customer Verification'
            ? {
                status: 'Pending' as const,
                rejectionReason: undefined,
                rejectedDate: undefined,
                rejectedAt: undefined,
                rejectedBy: undefined,
                rejectedStage: undefined,
              }
            : {}),
          history: [historyEntry, ...existingHistory],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  public getCustomerHistory(id: string): { date: string; event: string; remarks: string }[] {
    const applicant = this.getApplicantById(id);
    if (!applicant) return [];
    if (applicant.history && applicant.history.length > 0) {
      return applicant.history;
    }
    // Fallback default history if applicant was registered
    return [
      {
        date: applicant.appliedDate || new Date().toISOString().split('T')[0],
        event: 'Customer Registration',
        remarks: `Customer enrolled under ${applicant.groupName || 'Branch Collection'}`,
      }
    ];
  }

  // 2. Update KYC Verification
  public updateKycVerification(
    id: string,
    status: 'Pending' | 'Verified' | 'Rejected',
    remarks: string,
    managerName = 'Credit Manager'
  ): CreditApplicant {
    const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
    const nowStamp = new Date().toLocaleString();
    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        const previousStatus = app.kycStatus || 'Pending';
        const historyEntry = {
          date: nowStamp,
          event: status === 'Verified' ? 'KYC Verification' : status === 'Rejected' ? 'KYC Discrepancy Flagged' : 'KYC Reset',
          remarks: remarks || (status === 'Verified' ? `KYC verified by ${managerName}` : `KYC rejected by ${managerName}`),
          stage: 'KYC Verification',
          action: status,
          actor: managerName,
          previousStatus,
          updatedStatus: status,
        };
        const existingHistory = app.history || [];
        const resetDownstream =
          status !== 'Verified'
            ? {
                finalApprovalStatus: status === 'Rejected' ? app.finalApprovalStatus : ('Pending' as const),
                branchManagerApprovalStatus: 'Not Reached' as const,
              }
            : {};

        return {
          ...app,
          aadhaarFrontUrl: app.aadhaarFrontUrl,
          aadhaarBackUrl: app.aadhaarBackUrl,
          customerPhotoUrl: app.customerPhotoUrl,
          nomineePhotoUrl: app.nomineePhotoUrl,
          kycStatus: status,
          kycRemarks: remarks,
          kycVerifiedBy: managerName,
          kycVerifiedAt: nowStamp,
          ...resetDownstream,
          ...(status === 'Verified' && app.correctionStage === 'KYC Verification'
            ? { correctionRequested: false, correctionStage: undefined, correctionRemarks: undefined }
            : {}),
          ...(status === 'Rejected'
            ? {
                status: 'Rejected' as const,
                rejectionReason: remarks || `KYC rejected by ${managerName}`,
                rejectedDate: nowDate,
                rejectedAt: nowStamp,
                rejectedBy: managerName,
                rejectedStage: 'KYC Verification',
              }
            : app.rejectedStage === 'KYC Verification'
            ? {
                status: 'Pending' as const,
                rejectionReason: undefined,
                rejectedDate: undefined,
                rejectedAt: undefined,
                rejectedBy: undefined,
                rejectedStage: undefined,
              }
            : {}),
          history: [historyEntry, ...existingHistory],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  // 3. Update Document Item Status (PDF Digital KYC Document Verification)
  public updateDocumentStatus(
    applicantId: string,
    docId: string,
    status: 'verified' | 'rejected' | 'pending',
    remarks?: string,
    managerName = 'Credit Manager'
  ): CreditApplicant {
    this.applicants = this.applicants.map(app => {
      if (app.id === applicantId) {
        // Preserve existing/synced multi-document checklist (4-doc JLG/Customer or 5-doc Business Loan)
        const currentDocs = (app.documents && app.documents.length > 0)
          ? app.documents
          : createPdfCompliantDocuments(app, app.documents);

        let updatedDocName = 'Document';
        const updatedDocs = currentDocs.map(doc => {
          const cleanDocId = docId.toLowerCase().trim();
          const currentId = doc.id.toLowerCase().trim();
          const isMatch = currentId === cleanDocId ||
            currentId.endsWith(cleanDocId.replace(app.id.toLowerCase(), '').replace(/^-/, '')) ||
            (cleanDocId.includes('aadhaar-front') && currentId.includes('aadhaar-front')) ||
            (cleanDocId.includes('aadhaar-back') && currentId.includes('aadhaar-back')) ||
            (cleanDocId.includes('customer-photo') && currentId.includes('customer-photo')) ||
            (cleanDocId.includes('nominee-photo') && currentId.includes('nominee-photo')) ||
            (cleanDocId.includes('aadhaar_front') && currentId.includes('aadhaar-front')) ||
            (cleanDocId.includes('aadhaar_back') && currentId.includes('aadhaar-back'));

          if (isMatch) {
            updatedDocName = doc.name;
            return {
              ...doc,
              status,
              remarks: status === 'rejected' ? (remarks || 'Document discrepancy flagged') : undefined,
              verifiedAt: status === 'verified' ? new Date().toISOString().split('T')[0] : undefined,
            };
          }
          return doc;
        });

        const previousStatus = app.documentStatus || 'Pending';
        const overallDocStatus = calculateOverallDocumentStatus(updatedDocs);
        const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
        const nowStamp = new Date().toLocaleString();

        const historyEntry = {
          date: nowStamp,
          event: 'Document Verification Updated',
          remarks: `${updatedDocName} marked as ${status.toUpperCase()} by ${managerName}${remarks ? `: ${remarks}` : ''}`,
          stage: 'Document Verification',
          action: `${updatedDocName}: ${status}`,
          actor: managerName,
          previousStatus,
          updatedStatus: overallDocStatus,
        };
        const existingHistory = app.history || [];

        const isDocRejected = overallDocStatus === 'Rejected';
        const otherStagesRejected =
          app.customerVerificationStatus === 'Rejected' ||
          app.kycStatus === 'Rejected' ||
          app.recommendationStatus === 'Rejected' ||
          app.finalApprovalStatus === 'Rejected';

        return {
          ...app,
          documents: updatedDocs,
          documentStatus: overallDocStatus,
          ...(isDocRejected
            ? {
                status: 'Rejected' as const,
                rejectionReason: remarks || `${updatedDocName} rejected by ${managerName}`,
                rejectedDate: nowDate,
                rejectedAt: nowStamp,
                rejectedBy: managerName,
                rejectedStage: 'Document Verification',
              }
            : !otherStagesRejected && app.rejectedStage === 'Document Verification'
            ? {
                status: undefined,
                rejectionReason: undefined,
                rejectedDate: undefined,
                rejectedAt: undefined,
                rejectedBy: undefined,
                rejectedStage: undefined,
              }
            : {}),
          history: [historyEntry, ...existingHistory],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(applicantId)!;
  }

  // 3b. Bulk Stage 3 Document Verification action (Approve / Reject Stage 3)
  public verifyAllStageDocuments(
    applicantId: string,
    status: 'Verified' | 'Rejected',
    remarks: string,
    managerName = 'Credit Manager'
  ): CreditApplicant {
    const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
    const nowStamp = new Date().toLocaleString();
    this.applicants = this.applicants.map((app) => {
      if (app.id !== applicantId) return app;
      const previousStatus = app.documentStatus || 'Pending';
      const baseDocs =
        app.documents && app.documents.length > 0
          ? app.documents
          : createPdfCompliantDocuments(app, app.documents);
      const updatedDocs: VerificationDocument[] = baseDocs.map((doc) => ({
        ...doc,
        status: status === 'Verified' ? 'verified' : 'rejected',
        remarks: status === 'Rejected' ? remarks || 'Documents rejected by Credit Manager' : undefined,
        verifiedAt: status === 'Verified' ? new Date().toISOString().split('T')[0] : undefined,
      }));
      const historyEntry = {
        date: nowStamp,
        event: status === 'Verified' ? 'Document Verification Approved' : 'Document Verification Rejected',
        remarks: remarks || `All documents marked as ${status} by ${managerName}`,
        stage: 'Document Verification',
        action: status,
        actor: managerName,
        previousStatus,
        updatedStatus: status,
      };
      return {
        ...app,
        documents: updatedDocs,
        documentStatus: status,
        ...(status === 'Verified' && app.correctionStage === 'Document Verification'
          ? { correctionRequested: false, correctionStage: undefined, correctionRemarks: undefined }
          : {}),
        ...(status === 'Rejected'
          ? {
              status: 'Rejected' as const,
              rejectionReason: remarks || `Documents rejected by ${managerName}`,
              rejectedDate: nowDate,
              rejectedAt: nowStamp,
              rejectedBy: managerName,
              rejectedStage: 'Document Verification',
              branchManagerApprovalStatus: 'Not Reached' as const,
            }
          : {}),
        history: [historyEntry, ...(app.history || [])],
      };
    });
    this.saveState();
    return this.getApplicantById(applicantId)!;
  }

  // 4. Update Loan Recommendation (Strict PDF Module: Loan Recommendation)
  public updateLoanRecommendation(
    id: string,
    status: 'Approved' | 'Rejected' | 'Escalated',
    notes: string,
    recommendedAmount?: number,
    recommendedTenor?: number,
    managerName = 'Credit Manager',
    manualProposedEmi?: number
  ): CreditApplicant {
    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        const previousStatus = app.recommendationStatus || 'Pending';
        const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
        const nowStamp = new Date().toLocaleString();
        const historyEntry = {
          date: nowStamp,
          event: status === 'Approved' ? 'Loan Recommendation Submitted' : 'Loan Recommendation Rejected',
          remarks: `Recommendation: ${status === 'Approved' ? 'Recommended for Branch Manager Approval' : 'Not Recommended'}. Notes: ${notes || 'None'}. Manager: ${managerName}`,
          stage: 'Loan Recommendation',
          action: status,
          actor: managerName,
          previousStatus,
          updatedStatus: status,
        };
        const existingHistory = app.history || [];

        const recAmt = recommendedAmount || app.loanAmount;
        const recTenor = recommendedTenor || app.tenorWeeks;
        const cycle = normalizeLoanCycle(app.repaymentFrequency || 'Weekly');
        const hasManualEmi =
          manualProposedEmi !== undefined &&
          Number.isFinite(Number(manualProposedEmi)) &&
          Number(manualProposedEmi) > 0;
        const draftUpdated: CreditApplicant = {
          ...app,
          recommendationStatus: status,
          recommendationNotes: notes,
          recommendedAmount: recAmt,
          recommendedTenor: recTenor,
          recommendedBy: managerName,
          recommendedAt: nowStamp,
          ...(hasManualEmi
            ? {
                proposedEmi: Math.round(Number(manualProposedEmi)),
                manualEmiOverride: true,
                totalPayable: Math.round(Number(manualProposedEmi)) * Math.max(1, recTenor),
                totalInterest: Math.max(
                  0,
                  Math.round(Number(manualProposedEmi)) * Math.max(1, recTenor) - recAmt
                ),
              }
            : {}),
          ...(status !== 'Approved' ? { branchManagerApprovalStatus: 'Not Reached' as const } : {}),
          ...(status === 'Approved' && app.correctionStage === 'Loan Recommendation'
            ? { correctionRequested: false, correctionStage: undefined, correctionRemarks: undefined }
            : {}),
          ...(status === 'Rejected'
            ? {
                status: 'Rejected' as const,
                rejectionReason: notes || `Loan appraisal rejected by ${managerName}`,
                rejectedDate: nowDate,
                rejectedAt: nowStamp,
                rejectedBy: managerName,
                rejectedStage: 'Loan Appraisal',
              }
            : {}),
          history: [historyEntry, ...existingHistory],
        };
        if (hasManualEmi) {
          return draftUpdated;
        }
        const synced = this.resolveApplicantWithBmGroupPlan(draftUpdated);
        if (synced.proposedEmi !== draftUpdated.proposedEmi) {
          return synced;
        }
        const changedTerms =
          (recommendedAmount && recommendedAmount !== app.loanAmount) ||
          (recommendedTenor && recommendedTenor !== app.tenorWeeks);
        if (changedTerms && !app.manualEmiOverride) {
          const calc = calculateGroupLoanFees(recAmt, recTenor, app.interestRateAnnual, cycle);
          return {
            ...draftUpdated,
            proposedEmi: calc.weeklyEMI,
            totalPayable: calc.totalPayable,
          };
        }
        return draftUpdated;
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  // 5. Final Customer Approval (Strict PDF Workflow: Credit Manager → Branch Manager)
  public finalizeCustomerApproval(
    id: string,
    action: 'Approved' | 'Rejected',
    remarks: string,
    managerName = 'Credit Manager',
    finalApprovedAmount?: number
  ): CreditApplicant {
    const existingApp = this.getApplicantById(id);
    if (action === 'Approved' && existingApp) {
      if (
        existingApp.customerVerificationStatus !== 'Verified' ||
        existingApp.kycStatus !== 'Verified' ||
        existingApp.documentStatus !== 'Verified' ||
        existingApp.recommendationStatus !== 'Approved'
      ) {
        throw new Error(
          'Cannot complete Final Customer Approval until Customer Verification, KYC, Document Verification, and Loan Recommendation are all approved.'
        );
      }
      if (isCreditManagerRejected(existingApp)) {
        throw new Error('Rejected applications cannot be approved without clearing the rejection.');
      }
    }

    const sanctionNo = action === 'Approved' ? `GLF-SAN-2024-${Math.floor(100 + Math.random() * 900)}` : undefined;

    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        const previousStatus = app.finalApprovalStatus || 'Pending';
        const nowDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
        const nowStamp = new Date().toLocaleString();
        const approvedAmt = finalApprovedAmount && finalApprovedAmount > 0
          ? finalApprovedAmount
          : app.recommendedAmount || app.loanAmount;
        const historyItem = {
          date: nowStamp,
          event: action === 'Approved' ? 'Customer Approval Completed' : 'Customer Approval Rejected',
          remarks: `Credit Manager (${managerName}): ${remarks}. Next stage: ${
            action === 'Approved' ? 'Submitted to Branch Manager for Sanction Approval' : 'Application Held'
          }.`,
          stage: 'Customer Approval',
          action,
          actor: managerName,
          previousStatus,
          updatedStatus: action,
        };

        return {
          ...app,
          finalApprovalStatus: action,
          finalApprovalRemarks: remarks,
          approvedBy: managerName,
          approvedAt: nowStamp,
          sanctionLetterNo: app.sanctionLetterNo || sanctionNo,
          finalApprovedAmount: action === 'Approved' ? approvedAmt : app.finalApprovedAmount,
          branchManagerApprovalStatus: action === 'Approved' ? 'Pending' : 'Rejected',
          ...(action === 'Approved'
            ? {
                status: 'Approved' as const,
                correctionRequested: false,
                correctionStage: undefined,
                correctionRemarks: undefined,
              }
            : {
                status: 'Rejected' as const,
                rejectionReason: remarks || `Application rejected by ${managerName}`,
                rejectedDate: nowDate,
                rejectedAt: nowStamp,
                rejectedBy: managerName,
                rejectedStage: 'Customer Approval',
              }),
          history: [historyItem, ...(app.history || [])],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  // 6. Request Correction / Return for Correction on any stage (resets dependent downstream approvals)
  public requestStageCorrection(
    id: string,
    stage: WorkflowStageKey,
    remarks: string,
    managerName = 'Credit Manager'
  ): CreditApplicant {
    const nowStamp = new Date().toLocaleString();
    const stageLabels: Record<WorkflowStageKey, string> = {
      customer: 'Customer Verification',
      kyc: 'KYC Verification',
      docs: 'Document Verification',
      recommend: 'Loan Recommendation',
      approval: 'Customer Approval',
    };
    const stageLabel = stageLabels[stage];

    this.applicants = this.applicants.map((app) => {
      if (app.id !== id) return app;

      let previousStatus = 'Pending';
      const patch: Partial<CreditApplicant> = {
        status: 'Correction Requested',
        correctionRequested: true,
        correctionStage: stageLabel,
        correctionRemarks: remarks,
        correctionRequestedBy: managerName,
        correctionRequestedAt: nowStamp,
        finalApprovalStatus: 'Pending',
        branchManagerApprovalStatus: 'Not Reached',
      };

      if (stage === 'customer') {
        previousStatus = app.customerVerificationStatus;
        patch.customerVerificationStatus = 'Pending';
        patch.customerVerificationRemarks = remarks;
      } else if (stage === 'kyc') {
        previousStatus = app.kycStatus;
        patch.kycStatus = 'Pending';
        patch.kycRemarks = remarks;
      } else if (stage === 'docs') {
        previousStatus = app.documentStatus;
        patch.documentStatus = 'Incomplete';
      } else if (stage === 'recommend') {
        previousStatus = app.recommendationStatus;
        patch.recommendationStatus = 'Pending';
        patch.recommendationNotes = remarks;
      } else if (stage === 'approval') {
        previousStatus = app.finalApprovalStatus;
        patch.finalApprovalStatus = 'Pending';
        patch.finalApprovalRemarks = remarks;
      }

      const historyEntry = {
        date: nowStamp,
        event: `${stageLabel} — Correction Requested`,
        remarks: remarks || `Returned for correction by ${managerName}`,
        stage: stageLabel,
        action: 'Correction Requested',
        actor: managerName,
        previousStatus,
        updatedStatus: 'Correction Requested',
      };

      return {
        ...app,
        ...patch,
        history: [historyEntry, ...(app.history || [])],
      };
    });

    this.saveState();
    return this.getApplicantById(id)!;
  }

  // Update applicant profile fields (for corrections & edits)
  public updateApplicant(id: string, updates: Partial<CreditApplicant>): CreditApplicant {
    const cleanId = id.trim();
    this.applicants = this.applicants.map(app => {
      if (app.id === cleanId || app.customerId === cleanId) {
        const hasEmiPatch =
          'proposedEmi' in updates &&
          updates.proposedEmi !== undefined &&
          Number.isFinite(Number(updates.proposedEmi)) &&
          Number(updates.proposedEmi) > 0;
        const nextTenor = Math.max(
          1,
          Number(updates.tenorWeeks ?? app.recommendedTenor ?? app.tenorWeeks ?? 25)
        );
        const nextPrincipal = Math.max(
          0,
          Number(updates.loanAmount ?? app.recommendedAmount ?? app.loanAmount ?? 0)
        );
        const patchedEmi = hasEmiPatch ? Math.round(Number(updates.proposedEmi)) : undefined;
        return {
          ...app,
          ...updates,
          ...(hasEmiPatch && patchedEmi !== undefined
            ? {
                proposedEmi: patchedEmi,
                manualEmiOverride: updates.manualEmiOverride ?? true,
                totalPayable: updates.totalPayable ?? patchedEmi * nextTenor,
                ...(nextPrincipal > 0
                  ? {
                      totalInterest: Math.max(
                        0,
                        (updates.totalPayable ?? patchedEmi * nextTenor) - nextPrincipal
                      ),
                    }
                  : {}),
              }
            : {}),
          id: app.id,
          customerId: app.customerId,
          history: [
            {
              date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
              event: 'Applicant Details Corrected',
              remarks: 'Applicant profile details modified and saved.',
            },
            ...(app.history || []),
          ],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(cleanId)!;
  }

  // Add new applicant dynamically from customer registration / loan creation
  public addApplicant(applicantData: Partial<CreditApplicant> & { customerName: string; customerId: string }): CreditApplicant {
    const cleanAadhaar = applicantData.aadhaarNumber ? applicantData.aadhaarNumber.replace(/\D/g, '') : '';
    const cleanCustId = (applicantData.customerId || '').trim().toUpperCase();

    // Prevent duplicate applicant: Check if customerId or Aadhaar UID already exists
    const existingIndex = this.applicants.findIndex(a => {
      const aCustId = (a.customerId || '').trim().toUpperCase();
      const aAadhaar = a.aadhaarNumber ? a.aadhaarNumber.replace(/\D/g, '') : '';
      if (cleanCustId && aCustId === cleanCustId) return true;
      if (cleanAadhaar && cleanAadhaar.length === 12 && aAadhaar === cleanAadhaar) return true;
      return false;
    });

    if (existingIndex !== -1) {
      // Customer already exists! Merge/update existing record cleanly without wiping uploaded images or docs
      const existing = this.applicants[existingIndex];
      const mergedApplicant: CreditApplicant = {
        ...existing,
        ...applicantData,
        id: existing.id, // Preserve original APP-ID
        customerId: existing.customerId,
        customerPhotoUrl: applicantData.customerPhotoUrl || existing.customerPhotoUrl,
        aadhaarFrontUrl: applicantData.aadhaarFrontUrl || existing.aadhaarFrontUrl,
        aadhaarBackUrl: applicantData.aadhaarBackUrl || existing.aadhaarBackUrl,
        nomineePhotoUrl: applicantData.nomineePhotoUrl || existing.nomineePhotoUrl,
        nomineeAadhaarUrl: applicantData.nomineeAadhaarUrl || existing.nomineeAadhaarUrl,
        nomineePanUrl: applicantData.nomineePanUrl || existing.nomineePanUrl,
        nomineeVoterUrl: applicantData.nomineeVoterUrl || existing.nomineeVoterUrl,
        panCardUrl: applicantData.panCardUrl || existing.panCardUrl,
        voterIdUrl: applicantData.voterIdUrl || existing.voterIdUrl,
        smartCardUrl: applicantData.smartCardUrl || existing.smartCardUrl,
        passbookUrl: applicantData.passbookUrl || existing.passbookUrl,
        otherDocUrl: applicantData.otherDocUrl || existing.otherDocUrl,
        otherDocTitle: applicantData.otherDocTitle || existing.otherDocTitle,
        nomineeName: applicantData.nomineeName || existing.nomineeName,
        nomineeRelation: applicantData.nomineeRelation || existing.nomineeRelation,
        nomineePhone: applicantData.nomineePhone || existing.nomineePhone,
        nomineeDob: applicantData.nomineeDob || existing.nomineeDob,
        nomineeAge: applicantData.nomineeAge || existing.nomineeAge,
        nomineeAadhaar: applicantData.nomineeAadhaar || existing.nomineeAadhaar,
        nomineePanNumber: applicantData.nomineePanNumber || existing.nomineePanNumber,
        nomineeVoterId: applicantData.nomineeVoterId || existing.nomineeVoterId,
        nomineeRationCard: applicantData.nomineeRationCard || existing.nomineeRationCard,
        documents:
          applicantData.documents && applicantData.documents.length > 0
            ? applicantData.documents
            : existing.documents,
        customerVerificationStatus: existing.customerVerificationStatus !== 'Pending' ? existing.customerVerificationStatus : (applicantData.customerVerificationStatus || existing.customerVerificationStatus),
        kycStatus: existing.kycStatus !== 'Pending' ? existing.kycStatus : (applicantData.kycStatus || existing.kycStatus),
      };
      const syncedMerged = this.resolveApplicantWithBmGroupPlan(mergedApplicant);
      this.applicants[existingIndex] = syncedMerged;
      this.applicants = this.deduplicateApplicants(this.applicants);
      this.saveState();
      return syncedMerged;
    }

    const numericSuffixes = this.applicants
      .map((a) => {
        const m = String(a.id || '').match(/(\d+)$/);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => Number.isFinite(n));
    const nextNum = (numericSuffixes.length > 0 ? Math.max(...numericSuffixes) : 0) + 1;
    const newId = `APP-2024-${String(nextNum).padStart(3, '0')}`;

    const baseDraft = {
      id: newId,
      customerName: applicantData.customerName,
      customerPhotoUrl: applicantData.customerPhotoUrl,
      aadhaarFrontUrl: applicantData.aadhaarFrontUrl,
      aadhaarBackUrl: applicantData.aadhaarBackUrl,
      nomineePhotoUrl: applicantData.nomineePhotoUrl,
      nomineeAadhaarUrl: applicantData.nomineeAadhaarUrl,
      nomineePanUrl: applicantData.nomineePanUrl,
      nomineeVoterUrl: applicantData.nomineeVoterUrl,
      panCardUrl: applicantData.panCardUrl,
      voterIdUrl: applicantData.voterIdUrl,
      smartCardUrl: applicantData.smartCardUrl,
      passbookUrl: applicantData.passbookUrl,
      otherDocUrl: applicantData.otherDocUrl,
      otherDocTitle: applicantData.otherDocTitle,
    };

    const resolvedDocs =
      applicantData.documents && applicantData.documents.length > 0
        ? applicantData.documents
        : createPdfCompliantDocuments(baseDraft);

    const newApplicant: CreditApplicant = {
      id: newId,
      customerId: applicantData.customerId,
      customerName: applicantData.customerName,
      fatherOrSpouseName: applicantData.fatherOrSpouseName || 'Guardian',
      phone: applicantData.phone || '+91 98400 00000',
      alternatePhone: applicantData.alternatePhone,
      address: applicantData.address || 'Chennai',
      city: applicantData.city || 'Chennai',
      branchId: applicantData.branchId || 'BR-01',
      centerName: applicantData.centerName || 'Center 01 - Anna Nagar',
      groupName: applicantData.groupName || 'G-01 (Malar Sangam)',
      occupation: applicantData.occupation || 'Small Enterprise',
      monthlyIncome: applicantData.monthlyIncome || 25000,
      monthlyExpenses: applicantData.monthlyExpenses || 12000,
      existingLoans: applicantData.existingLoans || 0,
      existingMonthlyEmi: applicantData.existingMonthlyEmi || 0,
      creditScore: applicantData.creditScore || Math.floor(650 + Math.random() * 150),
      riskTier: applicantData.riskTier || 'Low Risk (Prime)',
      loanAmount: applicantData.loanAmount || 25000,
      loanProduct: applicantData.loanProduct || 'Weekly Micro-Loan (JLG)',
      tenorWeeks: applicantData.tenorWeeks || 25,
      repaymentFrequency: normalizeLoanCycle(applicantData.repaymentFrequency || 'Weekly'),
      proposedEmi: normalizeDefaultGroupEmi(applicantData.proposedEmi || 1400, {
        manualOverride: applicantData.manualEmiOverride,
      }),
      manualEmiOverride: applicantData.manualEmiOverride,
      loanPurpose: applicantData.loanPurpose || 'Business development / livestock',
      interestRateAnnual: applicantData.interestRateAnnual,
      insuranceFee: applicantData.insuranceFee,
      documentFee: applicantData.documentFee,
      totalDeductions: applicantData.totalDeductions,
      netDisbursement: applicantData.netDisbursement,
      totalPayable: applicantData.totalPayable,
      dob: applicantData.dob,
      age: applicantData.age,
      gender: applicantData.gender,
      maritalStatus: applicantData.maritalStatus,
      district: applicantData.district,
      state: applicantData.state,
      pincode: applicantData.pincode,
      bankName: applicantData.bankName,
      accountNumber: applicantData.accountNumber,
      ifscCode: applicantData.ifscCode,
      accountHolderName: applicantData.accountHolderName,
      nomineePhone: applicantData.nomineePhone,
      nomineeAadhaar: applicantData.nomineeAadhaar,
      nomineeDob: applicantData.nomineeDob,
      nomineeAge: applicantData.nomineeAge,
      nomineePanNumber: applicantData.nomineePanNumber,
      nomineeVoterId: applicantData.nomineeVoterId,
      nomineeRationCard: applicantData.nomineeRationCard,
      registeredBy: applicantData.registeredBy,
      customerVerificationStatus: applicantData.customerVerificationStatus || 'Pending',
      customerVerificationRemarks: applicantData.customerVerificationRemarks,
      aadhaarNumber: applicantData.aadhaarNumber || 'XXXX-XXXX-1234',
      panNumber: applicantData.panNumber,
      voterId: applicantData.voterId,
      rationCard: applicantData.rationCard,
      nomineeName: applicantData.nomineeName,
      nomineeRelation: applicantData.nomineeRelation,
      nomineePhotoUrl: applicantData.nomineePhotoUrl,
      nomineeAadhaarUrl: applicantData.nomineeAadhaarUrl,
      nomineePanUrl: applicantData.nomineePanUrl,
      nomineeVoterUrl: applicantData.nomineeVoterUrl,
      customerPhotoUrl: applicantData.customerPhotoUrl,
      aadhaarFrontUrl: applicantData.aadhaarFrontUrl,
      aadhaarBackUrl: applicantData.aadhaarBackUrl,
      panCardUrl: applicantData.panCardUrl,
      voterIdUrl: applicantData.voterIdUrl,
      smartCardUrl: applicantData.smartCardUrl,
      passbookUrl: applicantData.passbookUrl,
      otherDocUrl: applicantData.otherDocUrl,
      otherDocTitle: applicantData.otherDocTitle,
      kycStatus: applicantData.kycStatus || 'Pending',
      documents: resolvedDocs,
      documentStatus: 'Pending',
      recommendationStatus: 'Pending',
      finalApprovalStatus: 'Pending',
      branchManagerApprovalStatus: 'Not Reached',
      appliedDate: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
      history: applicantData.history && applicantData.history.length > 0
        ? applicantData.history
        : [
            {
              date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
              event: 'Submitted by CRO',
              remarks: `${applicantData.customerName} (${applicantData.loanProduct || 'Loan Application'}) submitted directly to Credit Manager appraisal queue.`,
            },
          ],
    };

    const syncedApplicant = this.resolveApplicantWithBmGroupPlan(newApplicant);
    this.applicants.unshift(syncedApplicant);
    this.applicants = this.deduplicateApplicants(this.applicants);
    this.saveState();
    return syncedApplicant;
  }

  // KPIs
  public getDashboardKpis() {
    const list = this.getApplicants();
    const pendingVerifications = list.filter(
      a => a.customerVerificationStatus === 'Pending' || a.kycStatus === 'Pending' || a.documentStatus === 'Pending'
    ).length;

    const approvalsToday = list.filter(a => a.finalApprovalStatus === 'Approved').length;
    const loansInReview = list.filter(a => a.recommendationStatus === 'Pending' || a.recommendationStatus === 'Escalated').length;
    const rejectedCases = list.filter(a => a.finalApprovalStatus === 'Rejected' || a.recommendationStatus === 'Rejected').length;

    return {
      pendingVerifications,
      approvalsToday,
      loansInReview,
      rejectedCases,
      totalQueue: list.length,
    };
  }

  public resetToDefault() {
    this.applicants = DEFAULT_APPLICANTS;
    this.saveState();
  }

  // ─── Branch Manager Approval Methods ───

  /**
   * Get all applications that have completed Credit Manager stages and are
   * eligible for Branch Manager review. Optionally filtered by branchId.
   */
  public getApplicationsForBranchManagerApproval(branchId?: string): CreditApplicant[] {
    const groups = getBranchCollectionGroups(null);
    return this.applicants
      .filter(app => {
        const cmComplete =
          app.customerVerificationStatus === 'Verified' &&
          app.kycStatus === 'Verified' &&
          app.documentStatus === 'Verified' &&
          app.recommendationStatus === 'Approved' &&
          app.finalApprovalStatus === 'Approved';

        if (!cmComplete) return false;

        if (branchId && branchId !== 'all') {
          if (!matchBranchId(branchId, app.branchId)) return false;
        }

        return app.branchManagerApprovalStatus === 'Pending';
      })
      .map((app) => this.resolveApplicantWithBmGroupPlan(app, groups));
  }

  /**
   * Get all applications that have reached Branch Manager stage (any status).
   * For the "All" tab view. Optionally filtered by branchId.
   */
  public getBranchManagerQueue(branchId?: string): CreditApplicant[] {
    const groups = getBranchCollectionGroups(null);
    return this.applicants
      .filter(app => {
        const cmComplete =
          app.customerVerificationStatus === 'Verified' &&
          app.kycStatus === 'Verified' &&
          app.documentStatus === 'Verified' &&
          app.recommendationStatus === 'Approved' &&
          app.finalApprovalStatus === 'Approved';

        if (!cmComplete) return false;

        if (branchId && branchId !== 'all') {
          if (!matchBranchId(branchId, app.branchId)) return false;
        }

        return app.branchManagerApprovalStatus !== 'Not Reached';
      })
      .map((app) => this.resolveApplicantWithBmGroupPlan(app, groups));
  }

  /**
   * Get Branch Manager approval history (approved + rejected). Optionally filtered by branchId.
   */
  public getBranchManagerApprovalHistory(branchId?: string): CreditApplicant[] {
    const groups = getBranchCollectionGroups(null);
    return this.applicants
      .filter(app => {
        if (branchId && branchId !== 'all') {
          if (!matchBranchId(branchId, app.branchId)) return false;
        }

        return app.branchManagerApprovalStatus === 'Approved' || app.branchManagerApprovalStatus === 'Rejected';
      })
      .map((app) => this.resolveApplicantWithBmGroupPlan(app, groups));
  }

  /**
   * Branch Manager approves a loan application.
   * Moves application to Stage 4: "Pending Admin Final Approval & TXN Disbursement".
   * Does NOT auto-disburse until Admin releases the transaction.
   */
  public branchManagerApprove(
    id: string,
    remarks: string,
    managerName: string,
    branchId: string,
    manualProposedEmi?: number
  ): CreditApplicant {
    const groups = getBranchCollectionGroups(null);
    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        const resolved = this.resolveApplicantWithBmGroupPlan(app, groups);
        const tenor = Math.max(1, Number(resolved.recommendedTenor || resolved.tenorWeeks || 25));
        const principal = Math.max(0, Number(resolved.recommendedAmount || resolved.loanAmount || 0));
        const hasManual =
          manualProposedEmi !== undefined &&
          Number.isFinite(Number(manualProposedEmi)) &&
          Number(manualProposedEmi) > 0;
        const finalEmi = hasManual ? Math.round(Number(manualProposedEmi)) : resolved.proposedEmi;
        const finalTotalPayable = hasManual
          ? finalEmi * tenor
          : resolved.totalPayable || finalEmi * tenor;
        const historyItem = {
          date: new Date().toLocaleString(),
          event: 'Branch Manager Sanctioned',
          remarks: `Branch Manager (${managerName}): ${remarks}. Forwarded for Admin Final Approval & Transaction Release.`,
        };
        return {
          ...resolved,
          proposedEmi: finalEmi,
          totalPayable: finalTotalPayable,
          ...(principal > 0 ? { totalInterest: Math.max(0, finalTotalPayable - principal) } : {}),
          ...(hasManual ? { manualEmiOverride: true } : {}),
          branchManagerApprovalStatus: 'Approved' as const,
          branchManagerRemarks: remarks,
          branchManagerApprovedBy: managerName,
          branchManagerApprovedAt: new Date().toLocaleString(),
          branchManagerBranchId: branchId,
          adminApprovalStatus: 'Pending' as const,
          history: [historyItem, ...(resolved.history || [])],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  /**
   * Branch Manager rejects a loan application.
   */
  public branchManagerReject(
    id: string,
    remarks: string,
    managerName: string,
    branchId: string
  ): CreditApplicant {
    this.applicants = this.applicants.map(app => {
      if (app.id === id) {
        return {
          ...app,
          branchManagerApprovalStatus: 'Rejected' as const,
          branchManagerRemarks: remarks,
          branchManagerApprovedBy: managerName,
          branchManagerApprovedAt: new Date().toLocaleString(),
          branchManagerBranchId: branchId,
          adminApprovalStatus: 'Not Reached' as const,
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  /**
   * Stage 4 (Final Admin Queue): BM-approved Group Loan applications awaiting Admin Final Approval & TXN.
   */
  public getApplicationsForAdminFinalApproval(branchId?: string): CreditApplicant[] {
    const groups = getBranchCollectionGroups(null);
    return this.applicants
      .filter((app) => {
        if (branchId && branchId !== 'all' && !matchBranchId(branchId, app.branchId)) {
          return false;
        }
        return (
          app.branchManagerApprovalStatus === 'Approved' &&
          app.adminApprovalStatus !== 'Approved' &&
          app.adminApprovalStatus !== 'Rejected'
        );
      })
      .map((app) => this.resolveApplicantWithBmGroupPlan(app, groups));
  }

  /**
   * Admin Final Approval & Transaction Release for BM-approved Group Loans:
   * 1. Marks applicant as Admin-approved with UTR & Transaction ID
   * 2. Writes immutable entry into unified LoanDisbursementTransactions ledger
   * 3. Activates MonitoredLoan with cycle-aware installment schedule
   * 4. Updates MonitoredCustomer active loan summary
   */
  public adminFinalApproveAndDisburse(
    id: string,
    params: {
      utrNumber: string;
      disbursementMode: 'NEFT' | 'IMPS' | 'RTGS' | 'Bank Transfer' | 'Cash Counter';
      remarks?: string;
      adminName: string;
      manualProposedEmi?: number;
    }
  ): CreditApplicant {
    const existing = this.getApplicantById(id);
    if (!existing) throw new Error('Application not found');

    const cycle = normalizeLoanCycle(existing.repaymentFrequency || 'Weekly');
    const principal = existing.recommendedAmount || existing.loanAmount || 25000;
    const tenor = existing.recommendedTenor || existing.tenorWeeks || 25;
    const feeBreakdown = calculateGroupLoanFees(principal, tenor, existing.interestRateAnnual, cycle);
    const hasManualEmi =
      params.manualProposedEmi !== undefined &&
      Number.isFinite(Number(params.manualProposedEmi)) &&
      Number(params.manualProposedEmi) > 0;
    const installmentAmount = hasManualEmi
      ? Math.round(Number(params.manualProposedEmi))
      : existing.proposedEmi || feeBreakdown.weeklyEMI;
    const manualEmiOverride = hasManualEmi ? true : existing.manualEmiOverride;
    const resolvedTotalPayable = hasManualEmi
      ? installmentAmount * Math.max(1, tenor)
      : existing.totalPayable && existing.totalPayable > 0
        ? Math.round(existing.totalPayable)
        : existing.proposedEmi
          ? Math.round(existing.proposedEmi * tenor)
          : feeBreakdown.totalPayable;
    const disbursedAtIso = new Date().toISOString();
    const branches = getStoredBranches();
    const matchedBranch = branches.find((b) => matchBranchId(b.id, existing.branchId));
    const resolvedBranchId = matchedBranch?.id || existing.branchId || 'BR-01';
    const resolvedBranchName = matchedBranch?.name || existing.branchId || 'Main Branch';

    const txn = recordLoanDisbursementTransaction({
      loanCategory: 'Group Loan',
      applicationId: existing.id,
      applicationNumber: existing.sanctionLetterNo || existing.id,
      customerId: existing.customerId,
      customerName: existing.customerName,
      customerPhone: existing.phone,
      branchId: resolvedBranchId,
      branchName: resolvedBranchName,
      groupName: existing.groupName,
      repaymentFrequency: cycle,
      principalAmount: principal,
      netDisbursedAmount: feeBreakdown.netDisbursement || principal,
      installmentAmount,
      manualEmiOverride,
      tenorUnits: tenor,
      utrNumber: params.utrNumber.trim(),
      disbursementMode: params.disbursementMode,
      approvedByAdmin: params.adminName,
      branchManagerApprovedBy: existing.branchManagerApprovedBy,
      creditManagerVerifiedBy: existing.approvedBy || existing.recommendedBy,
      originatedByCro: 'Field Officer (CRO)',
      status: 'Disbursed',
      disbursedAt: disbursedAtIso,
    });

    const matchingBmGroup = getBranchCollectionGroups(resolvedBranchId).find((g) => {
      const token = (existing.groupName || '').trim().toLowerCase();
      return (
        token === g.id.toLowerCase() ||
        token === g.name.toLowerCase() ||
        token.includes(g.id.toLowerCase()) ||
        token.includes(g.name.toLowerCase())
      );
    });

    const loanId = `LN-${existing.id.replace(/^APP-/, '')}`;
    upsertDisbursedMonitoredLoan({
      loanId,
      customerId: existing.customerId,
      customerName: existing.customerName,
      branchId: resolvedBranchId,
      branchName: resolvedBranchName,
      planName: `${existing.loanProduct || 'Group Loan'} (${cycle})`,
      principalAmount: principal,
      totalPayable: resolvedTotalPayable,
      installmentAmount,
      manualEmiOverride,
      tenorUnits: tenor,
      repaymentFrequency: cycle,
      collectionDay: matchingBmGroup?.collectionDay,
      startDate: disbursedAtIso.slice(0, 10),
      disbursementTransactionId: txn.id,
      disbursementUtr: params.utrNumber.trim(),
      disbursementMode: params.disbursementMode,
    });

    // Update customer active loan snapshot if present in monitoring master
    const custs = getMonitoredCustomers('all');
    let custUpdated = false;
    const nextCusts = custs.map((c) => {
      if (c.id === existing.customerId) {
        custUpdated = true;
        return {
          ...c,
          activeLoanId: loanId,
          activeLoanAmount: principal,
          outstandingBalance: resolvedTotalPayable,
          history: [
            {
              date: disbursedAtIso.slice(0, 10),
              event: 'Admin Final Approval & Disbursement',
              remarks: `TXN ${txn.id} (${params.disbursementMode} • UTR ${params.utrNumber.trim()}) • Net ₹${feeBreakdown.netDisbursement.toLocaleString('en-IN')}`,
            },
            ...(c.history || []),
          ],
        };
      }
      return c;
    });
    if (custUpdated) {
      saveMonitoredCustomers(nextCusts);
    }

    const approvedAtLabel = new Date(disbursedAtIso).toLocaleString();
    const historyItem = {
      date: approvedAtLabel,
      event: 'Admin Final Approval & TXN Disbursed',
      remarks: `Admin (${params.adminName}) released ${params.disbursementMode} TXN ${txn.id} / UTR ${params.utrNumber.trim()} (₹${feeBreakdown.netDisbursement.toLocaleString('en-IN')}). ${params.remarks || ''}`.trim(),
    };

    this.applicants = this.applicants.map((app) => {
      if (app.id === id) {
        return {
          ...app,
          proposedEmi: installmentAmount,
          totalPayable: resolvedTotalPayable,
          ...(manualEmiOverride ? { manualEmiOverride } : {}),
          adminApprovalStatus: 'Approved' as const,
          adminApprovedBy: params.adminName,
          adminApprovedAt: approvedAtLabel,
          adminRemarks: params.remarks || 'Final sanction & disbursement TXN verified.',
          disbursementTransactionId: txn.id,
          disbursementUtr: params.utrNumber.trim(),
          disbursementMode: params.disbursementMode,
          disbursedAmount: feeBreakdown.netDisbursement,
          disbursedAt: approvedAtLabel,
          history: [historyItem, ...(app.history || [])],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }

  public adminRejectApplication(id: string, remarks: string, adminName: string): CreditApplicant {
    const nowLabel = new Date().toLocaleString();
    this.applicants = this.applicants.map((app) => {
      if (app.id === id) {
        return {
          ...app,
          adminApprovalStatus: 'Rejected' as const,
          adminApprovedBy: adminName,
          adminApprovedAt: nowLabel,
          adminRemarks: remarks,
          history: [
            {
              date: nowLabel,
              event: 'Admin Final Approval Rejected',
              remarks: `Admin (${adminName}): ${remarks}`,
            },
            ...(app.history || []),
          ],
        };
      }
      return app;
    });
    this.saveState();
    return this.getApplicantById(id)!;
  }
}

export const creditManagerService = new CreditManagerService();
