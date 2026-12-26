// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Resignation & Exit Module Types
// Role-Based Multi-Stage Clearance:
// • CRO: Stage 1 (BM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Branch Manager: Stage 1 (BM Role) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Credit Manager: Stage 1 (CM Role) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • HR Official: 1-Step Approval (HR Apply → Admin Approval Only)
// ──────────────────────────────────────────────────

import { type UserRole } from './index';

export type ResignationCategory = 'STANDARD_NOTICE' | 'IMMEDIATE_EMERGENCY';

export type ResignationWorkflowType =
  | 'CRO_FOUR_STAGE'
  | 'BM_FOUR_STAGE'
  | 'CM_FOUR_STAGE'
  | 'HR_ONE_STEP';

export type ResignationStatus =
  | 'SUBMITTED_STAGE_1_PENDING'        // CRO: Awaiting Stage 1 Branch Manager approval
  | 'STAGE_1_APPROVED_STAGE_2_PENDING' // Stage 2: Awaiting HR acceptance (CRO post-BM, BM/CM post-submit)
  | 'STAGE_2_APPROVED_STAGE_3_PENDING' // Stage 3: Awaiting Admin acceptance
  | 'STAGE_3_APPROVED_STAGE_4_PENDING' // Stage 4: Awaiting HR final check & relieving approval
  | 'PENDING_ADMIN_SINGLE_STEP'        // HR 1-Step: Applied by HR, awaiting Admin only
  | 'RESIGNATION_APPROVED_NOTICE_PERIOD' // Approved with future effective relieving date (still on notice)
  | 'SCHEDULED_RELIEVING'              // HR finalized with future effective relieving date (active until LWD)
  | 'FINAL_APPROVED_RELIEVED'          // Resignation approved & relieved (Stage 4 HR OR HR 1-Step Admin)
  | 'STAGE_3_APPROVED_RELIEVED'        // Legacy relieved status (preserved for backwards compatibility)
  | 'WITHDRAWN'                        // Withdrawn by employee before final relieving
  | 'REJECTED';                        // Rejected by approving authority

export interface ResignationPortfolioItem {
  id: string;
  type: 'GROUP_LOAN' | 'BUSINESS_LOAN' | 'PENDING_VERIFICATION' | 'VAULT_CUSTODY';
  customerName: string;
  customerMobile: string;
  loanId?: string;
  centerGroup?: string;
  balanceAmount?: number;
}

export interface Stage1BranchManagerApproval {
  isApproved: boolean;
  isSelfInitiatedStage1?: boolean;
  stage1Label?: string;
  approvedBy?: string;
  approvedAt?: string;
  comments?: string;
  portfolioReassigned: boolean;
  replacementEmployeeId?: string;
  replacementEmployeeName?: string;
  transferredItemsCount: number;
  reassignedRouteDetails?: string;
  fieldCashZeroDuesConfirmed: boolean;
  receiptBooksSurrendered: boolean;
  vaultKeysAppraisalFilesHandedOver: boolean;
}

export interface Stage2HRApproval {
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  comments?: string;
  workingDaysServedVerified: boolean;
  medicalEmergencyWaiverApproved: boolean;
  companyIdCardAssetsReturned: boolean;
  leaveOdFnfSettlementCalculated: boolean;
}

export interface Stage3AdminApproval {
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  comments?: string;
  loginDeactivated: boolean;
  relievedAt?: string;
  officialRelievingLetterRefNo?: string;
}

export interface Stage4HRFinalApproval {
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  comments?: string;
  fnfFinalized: boolean;
  loginDeactivated: boolean;
  relievedAt?: string;
  officialRelievingLetterRefNo?: string;
}

export interface ResignationRejectionInfo {
  rejectedBy: string;
  rejectedRole: string;
  rejectedAt: string;
  reason: string;
  stage: string;
}

export interface ResignationRecord {
  id: string; // e.g. GLF/EXIT/2026/001
  employeeId: string; // e.g. GLF-EMP-004
  userUid?: string;
  employeeName: string;
  designation: 'Customer Relationship Officer (CRO)' | 'Credit Manager' | 'HR Official' | 'Branch Manager';
  role: UserRole;
  workflowType: ResignationWorkflowType;
  branchId: string;
  branchName: string;
  dateOfJoining: string; // YYYY-MM-DD
  initiationDate: string; // YYYY-MM-DD
  resignationDate: string; // YYYY-MM-DD
  category: ResignationCategory;
  roleNoticeRequirementDays: 30 | 60 | 90; // CRO: 30, CM/HR: 60, BM: 90
  actualWorkingDaysServed: number;
  finalLastWorkingDay: string; // YYYY-MM-DD
  reason: string;
  handoverNotes?: string;

  // Emergency / Medical Proof
  emergencyMedicalRefNo?: string; // e.g. MED-REF-4091
  emergencyHospitalDetails?: string;
  emergencyProofDocUrl?: string;

  // Status & Multi-Stage Approvals
  status: ResignationStatus;
  stage1: Stage1BranchManagerApproval;
  stage2: Stage2HRApproval;
  stage3: Stage3AdminApproval;
  stage4?: Stage4HRFinalApproval;
  rejectionInfo?: ResignationRejectionInfo;

  // Portfolio items assigned to this employee
  activePortfolioItems: ResignationPortfolioItem[];

  createdAt: string;
  updatedAt: string;
  effectiveRelievingDate?: string;
  scheduledRelievingApprovedAt?: string;
  relievedTimestampIso?: string;
  withdrawnAt?: string;
  withdrawalReason?: string;
}
