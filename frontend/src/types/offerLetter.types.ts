// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin-Only Employee Onboarding & Offer Letter Types
// Defines workflow stages, Annexure A compensation structure synced with Payroll,
// Official Offer Letter versions, QR verification tokens, and Audit logs.
// ──────────────────────────────────────────────────

import type { CostCenter, EmploymentType } from './hrPayroll.types';

export type OnboardingWorkflowStage =
  | 'DRAFT_CREATED'
  | 'ROLE_BRANCH_ASSIGNED'
  | 'KYC_PENDING'
  | 'KYC_VERIFIED'
  | 'SALARY_CONFIGURED'
  | 'ADMIN_APPROVED'
  | 'OFFER_GENERATED'
  | 'OFFER_ISSUED'
  | 'OFFER_ACCEPTED'
  | 'OFFER_DECLINED'
  | 'JOINING_COMPLETED'
  | 'ACTIVE'
  | 'REVOKED';

export type OfferLetterStatus =
  | 'GENERATED'
  | 'ISSUED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CLARIFICATION_REQUESTED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'REVOKED';

export interface CompanySignatoryConfig {
  companyName: string;
  registeredOfficeAddress: string;
  officialEmail: string;
  officialPhone?: string;
  officialWebsite?: string;
  cinNumber?: string;
  gstNumber?: string;
  rbiNbfcRegistration?: string;
  authorizedSignatoryName: string;
  authorizedSignatoryDesignation: string;
  useOfficialSeal: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export interface OfferSalaryAnnexure {
  baseMonthly: number;
  hraMonthly: number;
  specialAllowanceMonthly: number;
  conveyanceAllowanceMonthly: number;
  otherAllowancesMonthly: number;
  variableIncentiveMonthly: number;
  monthlyGross: number;
  employerPfMonthly: number;
  employerEsiMonthly: number;
  employeePfMonthly: number;
  employeeEsiMonthly: number;
  professionalTaxMonthly: number;
  totalDeductionsMonthly: number;
  netMonthlyTakeHome: number;
  annualCtc: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  salaryPaymentCycle: string;
}

export interface OnboardingCandidateRecord {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  mobile: string;
  dob?: string;
  gender?: 'Male' | 'Female' | 'Other' | 'Prefer not to say' | '';
  residentialAddress: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  profilePhotoUrl?: string;

  // Admin-Controlled Employment Assignment
  assignedBranchId: string;
  assignedBranchName: string;
  department: string;
  designation: string;
  assignedRole: 'HR' | 'BRANCH_MANAGER' | 'CREDIT_MANAGER' | 'CRO' | 'AREA_MANAGER' | 'ACCOUNTANT' | 'AUDITOR';
  assignedPermissions: string[];
  reportingManagerId?: string;
  reportingManagerName: string;
  employmentType: EmploymentType;
  workLocation: string;
  shiftId?: string;
  joiningDate: string;
  probationMonths: number;
  noticePeriodDays: number;
  costCenter: CostCenter;

  // Salary & Payroll Engine Synchronization
  salaryAnnexure: OfferSalaryAnnexure;
  salaryApprovedBy?: string;
  salaryApprovedAt?: string;

  // Digital KYC Vault Integration
  panVerified: boolean;
  aadhaarVerified: boolean;
  bgvStatus: 'pending' | 'in_progress' | 'verified' | 'failed';
  kycVerified: boolean;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;
  bankVerified: boolean;
  educationalDocsUploaded?: boolean;
  previousEmploymentDocsUploaded?: boolean;
  joiningFormalitiesCompleted: boolean;

  // Onboarding Stage & Authorizations
  stage: OnboardingWorkflowStage;
  adminApproved: boolean;
  adminApprovedBy?: string;
  adminApprovedAt?: string;
  activeOfferLetterId?: string;
  offerLetterRef?: string;
  activationAuthorizedBy?: string;
  activationAuthorizedAt?: string;
  accountActivatedAt?: string;
  accountStatus: 'INACTIVE_ONBOARDING' | 'ACTIVE' | 'DISABLED' | 'RELIEVED';
  passwordSetupToken?: string;

  createdBy: string;
  createdByRole: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfferEmailDeliveryLog {
  id: string;
  offerLetterId: string;
  offerReference: string;
  recipientEmail: string;
  subject: string;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  sentAt: string;
  errorMessage?: string;
}

export interface OfferLetterRecord {
  id: string;
  onboardingId: string;
  employeeId: string;
  employeeName: string;
  candidateEmail: string;
  candidateMobile: string;
  candidateAddress: string;
  branchId: string;
  branchName: string;
  department: string;
  designation: string;
  assignedRole: string;
  reportingManagerName: string;
  workLocation: string;
  employmentType: EmploymentType;
  joiningDate: string;
  probationMonths: number;
  noticePeriodDays: number;

  offerReference: string;
  versionNo: number;
  status: OfferLetterStatus;
  supersededByOfferId?: string;
  supersededByReference?: string;

  verificationToken: string;
  verificationCode: string;
  verificationUrl: string;

  salaryAnnexure: OfferSalaryAnnexure;
  pdfFileName: string;
  pdfStorageRef: string;
  pdfDataUrl?: string;
  pdfSha256: string;

  emailDeliveryStatus: 'QUEUED' | 'SENT' | 'FAILED';
  emailSentAt?: string;
  emailSubject: string;
  emailError?: string;

  adminAuthorizedBy: string;
  adminAuthorizedAt: string;
  triggeredBy: string;
  issuedAt: string;
  expiresAt: string;
  acceptedAt?: string;
  declinedAt?: string;
  clarificationRequestedAt?: string;
  candidateRemarks?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokedReason?: string;
  createdAt: string;
}

export interface OnboardingSecurityAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  employeeId: string;
  offerReference?: string;
  action: string;
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED';
  summary: string;
}

export interface PublicOfferVerificationResult {
  verificationStatus: 'Valid' | 'Superseded' | 'Revoked' | 'Not Found';
  offerReference?: string;
  versionNo?: number;
  employeeName?: string;
  employeeId?: string;
  designation?: string;
  branchName?: string;
  issuedDate?: string;
  validUntilDate?: string;
  offerStatus?: OfferLetterStatus;
  supersededByReference?: string;
  companyName?: string;
}

export interface OfferPortalNotificationItem {
  id: string;
  targetAudience: 'ADMIN' | 'HR' | 'CANDIDATE';
  employeeId: string;
  offerReference: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}
