// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Management Types
// Unified Employee Directory, 8-Tab Profile, Onboarding, Documents & KYC,
// Performance Reviews, 17-Step Exit & Offboarding, Reports & Audit Logs
// ──────────────────────────────────────────────────

import type { UserRole } from './auth.types';
import type { PDFRole, PDFEmployeeStatus } from '../utils/employeeDirectoryMerge';
import type { BgvStatus, CostCenter, DocumentVault, EmploymentType, SalaryRevision } from './hrPayroll.types';
import type { AttendancePrimaryStatus } from './hrAttendance.types';

export type ExtendedEmploymentStatus =
  | 'active'
  | 'inactive'
  | 'probation'
  | 'notice_period'
  | 'pending_activation'
  | 'relieved';

export interface EmployeeTransferHistoryEntry {
  id: string;
  employeeId: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  effectiveDate: string;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

export interface EmployeeExtendedProfile {
  employeeId: string;
  // Personal Information
  dob?: string;
  gender?: 'Male' | 'Female' | 'Other' | 'Prefer not to say' | '';
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bloodGroup?: string;
  photoUrl?: string;
  // Employment Information
  department: string;
  designation: string;
  reportingManager?: string;
  joiningDate: string;
  employmentType: EmploymentType;
  probationMonths: number;
  confirmationDate?: string;
  employmentStatus: ExtendedEmploymentStatus;
  // KYC extras
  addressProofStatus?: 'pending' | 'verified' | 'rejected';
  identityProofStatus?: 'pending' | 'verified' | 'rejected';
  // Onboarding tracker
  onboardingProgress?: {
    accountCreated: boolean;
    branchRoleAssigned: boolean;
    shiftConfigured: boolean;
    salaryConfigured: boolean;
    documentsUploaded: boolean;
    kycVerified: boolean;
    activatedAt?: string;
    activatedBy?: string;
  };
  transferHistory?: EmployeeTransferHistoryEntry[];
  updatedBy?: string;
  updatedAt?: string;
}

export interface UnifiedEmployeeRecord {
  id: string; // Authoritative Employee ID (e.g. EMP-001)
  staffProfileId?: string;
  name: string;
  username?: string;
  role: PDFRole;
  roleLabel: string;
  designation: string;
  department: string;
  branchId: string;
  branchName: string;
  reportingManager: string;
  mobile: string;
  email: string;
  joiningDate: string;
  employmentType: EmploymentType;
  status: PDFEmployeeStatus;
  employmentStatus: ExtendedEmploymentStatus;
  kycStatus: BgvStatus;
  todayAttendanceStatus: AttendancePrimaryStatus;
  assignedShiftName: string;
  assignedShiftId?: string;
  photoUrl?: string;
  extended: EmployeeExtendedProfile;
  docVault: DocumentVault | null;
  activeSalary: SalaryRevision | null;
  createdAt: string;
  updatedAt: string;
}

export type EmployeeDocumentCategory =
  | 'Resume'
  | 'Offer Letter'
  | 'Appointment Letter'
  | 'Joining Documents'
  | 'Educational Documents'
  | 'Experience Certificates'
  | 'Employee ID Card'
  | 'Aadhaar Proof'
  | 'PAN Proof'
  | 'Address Proof'
  | 'Identity Proof'
  | 'Relieving Letter'
  | 'Other Authorized Document';

export type DocumentVerificationState = 'pending' | 'verified' | 'rejected' | 'correction_requested';

export interface DocumentVerificationHistoryItem {
  id: string;
  action: 'UPLOADED' | 'VERIFIED' | 'REJECTED' | 'CORRECTION_REQUESTED' | 'UPDATED';
  actorName: string;
  actorRole: string;
  timestamp: string;
  remarks: string;
}

export interface EmployeeDocumentItem {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  category: EmployeeDocumentCategory;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  // Authenticated internal storage key or data URL (never public URLs)
  privateRef: string;
  expiryDate?: string;
  status: DocumentVerificationState;
  remarks?: string;
  uploadedBy: string;
  uploadedAt: string;
  verifiedBy?: string;
  verifiedAt?: string;
  history: DocumentVerificationHistoryItem[];
}

export interface EmployeeGoalRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  title: string;
  kpiMetric: string;
  targetValue: string;
  achievedValue: string;
  dueDate: string;
  status: 'in_progress' | 'completed' | 'needs_review';
  recordedBy: string;
  updatedAt: string;
}

export interface EmployeePerformanceReview {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  reviewPeriod: string; // e.g. 2026-12
  kpiScoreSummary: string;
  managerFeedback: string;
  rating: 1 | 2 | 3 | 4 | 5;
  reviewerName: string;
  reviewerRole: string;
  reviewedAt: string;
}

export interface EmployeeTrainingRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  programName: string;
  provider: string;
  completionDate: string;
  status: 'enrolled' | 'completed' | 'certified';
  recordedBy: string;
}

export interface EmployeePromotionRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  previousDesignation: string;
  newDesignation: string;
  effectiveDate: string;
  remarks: string;
  approvedBy: string;
  createdAt: string;
}

export interface EmployeeRecognitionRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  awardedDate: string;
  notes: string;
  awardedBy: string;
}

export type ExitType =
  | 'Resignation'
  | 'Retirement'
  | 'Contract Completion'
  | 'Termination'
  | 'Other Authorized Exit';

export type ExitWorkflowStatus =
  | 'Exit Requested'
  | 'Under HR Review'
  | 'Notice Period'
  | 'Clearance Pending'
  | 'Settlement Pending'
  | 'Exit Completed'
  | 'Cancelled';

export interface ExitAssetReturnItem {
  assetName: string;
  assetCode?: string;
  returned: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface ExitStepState {
  stepNumber: number; // 1..17
  key: string;
  label: string;
  completed: boolean;
  completedBy?: string;
  completedAt?: string;
  remarks?: string;
}

export interface ExitWorkflowRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
  department: string;
  designation: string;
  role: UserRole;
  exitType: ExitType;
  reason: string;
  requestedDate: string;
  noticePeriodDays: number;
  approvedLastWorkingDate: string;
  status: ExitWorkflowStatus;
  managerApproved: boolean;
  managerApprovedBy?: string;
  managerApprovedAt?: string;
  workHandoverTo?: string;
  handoverCompleted: boolean;
  assets: ExitAssetReturnItem[];
  departmentClearances: {
    operations: boolean;
    itSecurity: boolean;
    financeAccounts: boolean;
    hr: boolean;
  };
  pendingLeaveReviewed: boolean;
  leaveAdjustmentSummary?: string;
  fnfSettlementId?: string;
  financeApproved: boolean;
  financeApprovedBy?: string;
  exitInterviewNotes?: string;
  relievingLetterRef?: string;
  experienceCertRef?: string;
  accountDeactivated: boolean;
  accountDeactivatedAt?: string;
  accountDeactivatedBy?: string;
  steps: ExitStepState[];
  linkedResignationId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeLifecycleAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  employeeId: string;
  action: string;
  module: 'DIRECTORY' | 'ONBOARDING' | 'KYC_DOCUMENTS' | 'PERFORMANCE' | 'EXIT' | 'REPORTS';
  summary: string;
}

export interface EmployeeManagementDashboardKPIs {
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  presentToday: number;
  absentToday: number;
  employeesOnLeave: number;
  lateCheckIns: number;
  currentlyWorking: number;
  newJoiners: number;
  employeesOnProbation: number;
  servingNoticePeriod: number;
  pendingKycVerification: number;
  pendingLeaveApprovals: number;
  pendingAttendanceCorrections: number;
  pendingExitRequests: number;
}

export interface EmployeeOnboardInput {
  fullName: string;
  employeeId?: string;
  email: string;
  mobile: string;
  username?: string;
  password?: string;
  role: 'HR' | 'BRANCH_MANAGER' | 'CREDIT_MANAGER' | 'CRO';
  branchId: string;
  department: string;
  designation: string;
  reportingManager: string;
  joiningDate: string;
  employmentType: EmploymentType;
  probationMonths: number;
  dob?: string;
  gender?: 'Male' | 'Female' | 'Other' | 'Prefer not to say' | '';
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bloodGroup?: string;
  shiftId?: string;
  costCenter: CostCenter;
  baseMonthly: number;
  hraMonthly?: number;
  specialAllowance?: number;
  pfApplicable?: boolean;
  esiApplicable?: boolean;
  panNumber?: string;
  aadhaarNumber?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  bankName?: string;
  activateNow?: boolean;
}
