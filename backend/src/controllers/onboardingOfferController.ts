// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin-Only Employee Onboarding & Automated Offer Letter Controller
// Enforces strict Admin-only creation, role/branch/salary approval, idempotent automated
// offer generation (GLF/HR/OL/YYYY/####), Digital KYC Vault sync, QR verification,
// candidate portal response, gated activation, and immutable security audit logging.
// ──────────────────────────────────────────────────

import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  type AuthenticatedRequest,
  isBackendAdminRole,
  isBackendTokenRevoked,
} from '../middleware/authMiddleware';
import {
  type BackendCompanySignatoryConfig,
  type BackendOfferSalaryAnnexure,
  generateOfficialOfferLetterPdfBuffer,
} from '../services/offerLetterPdfService';

export type BackendOnboardingStage =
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

export type BackendOfferLetterStatus =
  | 'GENERATED'
  | 'ISSUED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CLARIFICATION_REQUESTED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'REVOKED';

export interface BackendOnboardingRecord {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  mobile: string;
  dob?: string;
  gender?: string;
  residentialAddress?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  profilePhotoRef?: string;

  assignedBranchId: string;
  assignedBranchName: string;
  department: string;
  designation: string;
  assignedRole: string;
  assignedPermissions: string[];
  reportingManagerId?: string;
  reportingManagerName: string;
  employmentType: 'full_time' | 'consultant' | 'intern';
  workLocation: string;
  shiftId?: string;
  joiningDate: string;
  probationMonths: number;
  noticePeriodDays: number;
  costCenter: string;

  salaryAnnexure: BackendOfferSalaryAnnexure;
  salaryApprovedBy?: string;
  salaryApprovedAt?: string;

  // Digital KYC Vault reuse
  panNumber?: string;
  panVerified: boolean;
  aadhaarNumber?: string;
  aadhaarVerified: boolean;
  bgvStatus: 'pending' | 'in_progress' | 'verified' | 'failed';
  kycVerified: boolean;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  bankName?: string;
  bankVerified: boolean;
  joiningFormalitiesCompleted: boolean;

  onboardingStage: BackendOnboardingStage;
  adminApproved: boolean;
  adminApprovedBy?: string;
  adminApprovedAt?: string;
  activeOfferLetterId?: string;
  offerLetterRef?: string;
  activationAuthorizedBy?: string;
  activationAuthorizedAt?: string;
  accountActivatedAt?: string;
  accountStatus: 'INACTIVE_ONBOARDING' | 'ACTIVE' | 'DISABLED' | 'RELIEVED';

  createdBy: string;
  createdByRole: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackendOfferLetterRecord {
  id: string;
  onboardingId: string;
  employeeId: string;
  employeeName: string;
  candidateEmail: string;
  branchId: string;
  branchName: string;
  department: string;
  designation: string;
  reportingManager: string;
  workLocation: string;
  employmentType: string;
  joiningDate: string;
  probationMonths: number;
  noticePeriodDays: number;

  offerReference: string;
  versionNo: number;
  status: BackendOfferLetterStatus;
  supersededByOfferId?: string;
  supersededByReference?: string;

  verificationToken: string;
  verificationTokenHash: string;
  verificationCode: string;
  verificationUrl: string;

  salaryAnnexure: BackendOfferSalaryAnnexure;
  pdfFileName: string;
  pdfStorageRef: string;
  pdfSha256: string;
  pdfBase64: string;

  emailDeliveryStatus: 'QUEUED' | 'SENT' | 'FAILED';
  emailSentAt?: string;
  emailSubject?: string;
  emailLastError?: string;

  adminAuthorizedBy: string;
  adminAuthorizedAt: string;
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

export interface BackendOnboardingAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  employeeId: string;
  offerReference?: string;
  action: string;
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED';
  summary: string;
  metadata?: Record<string, unknown>;
}

const onboardingStore = new Map<string, BackendOnboardingRecord>();
const offerLettersStore = new Map<string, BackendOfferLetterRecord>();
const offerTokenIndex = new Map<string, string>(); // sha256(token) -> offerLetter.id
const yearSequenceMap = new Map<number, number>();
const employeeCounterState = { lastSeq: 0 };
const auditLogsStore: BackendOnboardingAuditEntry[] = [];

const defaultCompanyConfig: BackendCompanySignatoryConfig = {
  companyName: 'Golden Leaf Finance Pvt. Ltd.',
  registeredOfficeAddress: 'Corporate Head Office, Tamil Nadu, India',
  officialEmail: 'hr@goldenleaf.finance',
  officialPhone: '',
  officialWebsite: '',
  cinNumber: '',
  gstNumber: '',
  rbiNbfcRegistration: '',
  authorizedSignatoryName: 'Authorised Signatory',
  authorizedSignatoryDesignation: 'Head Office Administration',
};

let companyConfigState: BackendCompanySignatoryConfig = { ...defaultCompanyConfig };

function isNormalizedHR(role?: string): boolean {
  const norm = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return norm === 'hr_payroll_manager' || norm === 'hr';
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function appendOnboardingAudit(
  actorId: string,
  actorRole: string,
  employeeId: string,
  action: string,
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED',
  summary: string,
  offerReference?: string,
  metadata?: Record<string, unknown>
): void {
  auditLogsStore.unshift({
    id: `ONB-AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorId,
    actorRole,
    employeeId,
    offerReference,
    action,
    outcome,
    summary,
    metadata,
  });
}

function nextEmployeeId(): string {
  employeeCounterState.lastSeq += 1;
  let candidate = `GLF-EMP-${String(employeeCounterState.lastSeq).padStart(4, '0')}`;
  while (
    Array.from(onboardingStore.values()).some(
      (r) => r.employeeId.toLowerCase() === candidate.toLowerCase()
    ) ||
    isBackendTokenRevoked({ employeeId: candidate }).revoked
  ) {
    employeeCounterState.lastSeq += 1;
    candidate = `GLF-EMP-${String(employeeCounterState.lastSeq).padStart(4, '0')}`;
  }
  return candidate;
}

function allocateOfferReference(issueDateIso?: string): string {
  const yr = new Date(issueDateIso || Date.now()).getUTCFullYear();
  const nextSeq = (yearSequenceMap.get(yr) || 0) + 1;
  yearSequenceMap.set(yr, nextSeq);
  return `GLF/HR/OL/${yr}/${String(nextSeq).padStart(4, '0')}`;
}

export function computeBackendAnnexureA(input: {
  baseMonthly: number;
  hraMonthly?: number;
  specialAllowanceMonthly?: number;
  conveyanceAllowanceMonthly?: number;
  otherAllowancesMonthly?: number;
  variableIncentiveMonthly?: number;
  pfApplicable?: boolean;
  esiApplicable?: boolean;
  ptMonthly?: number;
  salaryPaymentCycle?: string;
}): BackendOfferSalaryAnnexure {
  const base = Math.max(0, Math.round(Number(input.baseMonthly || 0)));
  const hra = Math.max(0, Math.round(Number(input.hraMonthly ?? Math.round(base * 0.4))));
  const special = Math.max(0, Math.round(Number(input.specialAllowanceMonthly ?? Math.round(base * 0.25))));
  const conveyance = Math.max(0, Math.round(Number(input.conveyanceAllowanceMonthly ?? 0)));
  const other = Math.max(0, Math.round(Number(input.otherAllowancesMonthly ?? 0)));
  const variable = Math.max(0, Math.round(Number(input.variableIncentiveMonthly ?? 0)));

  const monthlyGross = base + hra + special + conveyance + other + variable;
  const pfBase = Math.min(base, 15000);
  const employerPf = input.pfApplicable !== false && base > 0 ? Math.round(pfBase * 0.12) : 0;
  const employeePf = input.pfApplicable !== false && base > 0 ? Math.round(pfBase * 0.12) : 0;
  const esiEligible = Boolean(input.esiApplicable) && monthlyGross > 0 && monthlyGross <= 21000;
  const employerEsi = esiEligible ? Math.round(monthlyGross * 0.0325) : 0;
  const employeeEsi = esiEligible ? Math.round(monthlyGross * 0.0075) : 0;
  const pt = Math.max(0, Math.round(Number(input.ptMonthly ?? (monthlyGross > 15000 ? 200 : 0))));
  const totalDeductions = employeePf + employeeEsi + pt;
  const netTakeHome = Math.max(0, monthlyGross - totalDeductions);
  const annualCtc = (monthlyGross + employerPf + employerEsi) * 12;

  return {
    baseMonthly: base,
    hraMonthly: hra,
    specialAllowanceMonthly: special,
    conveyanceAllowanceMonthly: conveyance,
    otherAllowancesMonthly: other,
    variableIncentiveMonthly: variable,
    monthlyGross,
    employerPfMonthly: employerPf,
    employerEsiMonthly: employerEsi,
    employeePfMonthly: employeePf,
    employeeEsiMonthly: employeeEsi,
    professionalTaxMonthly: pt,
    totalDeductionsMonthly: totalDeductions,
    netMonthlyTakeHome: netTakeHome,
    annualCtc,
    salaryPaymentCycle: input.salaryPaymentCycle || 'Monthly (1st Working Day)',
  };
}

function areOfferPrerequisitesSatisfied(rec: BackendOnboardingRecord): {
  ready: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!rec.adminApproved || !rec.adminApprovedBy) missing.push('Admin Approval');
  if (!rec.assignedBranchId || !rec.assignedRole || !rec.designation) {
    missing.push('Branch & Role Assignment');
  }
  if (!rec.salaryAnnexure || rec.salaryAnnexure.annualCtc <= 0 || rec.salaryAnnexure.baseMonthly <= 0) {
    missing.push('Approved Salary Structure');
  }
  if (!rec.kycVerified || rec.bgvStatus !== 'verified') {
    missing.push('Mandatory KYC & BGV Verification');
  }
  return { ready: missing.length === 0, missing };
}

function executeAutomatedOfferGeneration(
  rec: BackendOnboardingRecord,
  triggerActor: { uid: string; role: string },
  forceRevisionReason?: string
): { generated: boolean; offer?: BackendOfferLetterRecord; waitingReasons?: string[] } {
  const prereq = areOfferPrerequisitesSatisfied(rec);
  if (!prereq.ready) {
    return { generated: false, waitingReasons: prereq.missing };
  }

  // Idempotency guard: if an active non-superseded/non-revoked offer already exists and not explicitly revising, return it
  if (!forceRevisionReason && rec.activeOfferLetterId) {
    const existingActive = offerLettersStore.get(rec.activeOfferLetterId);
    if (
      existingActive &&
      existingActive.status !== 'SUPERSEDED' &&
      existingActive.status !== 'REVOKED' &&
      existingActive.status !== 'DECLINED'
    ) {
      return { generated: false, offer: existingActive };
    }
  }

  const existingVersions = Array.from(offerLettersStore.values()).filter(
    (o) => o.onboardingId === rec.id
  );
  const versionNo = existingVersions.reduce((mx, o) => Math.max(mx, o.versionNo), 0) + 1;

  const nowIso = new Date().toISOString();
  const issueDate = nowIso.slice(0, 10);
  const validUntilDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const offerReference = allocateOfferReference(issueDate);
  const offerId = `OL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const verificationCode = `GLF-VRF-${offerReference.replace(/[^A-Z0-9]/g, '').slice(-8)}`;
  const verificationUrl = `/verify-offer/${rawToken}`;

  // Supersede previous active versions cleanly
  for (const prev of existingVersions) {
    if (prev.status !== 'SUPERSEDED' && prev.status !== 'REVOKED') {
      prev.status = 'SUPERSEDED';
      prev.supersededByOfferId = offerId;
      prev.supersededByReference = offerReference;
    }
  }

  const empTypeLabel =
    rec.employmentType === 'consultant'
      ? 'Consultant'
      : rec.employmentType === 'intern'
      ? 'Intern'
      : 'Full-Time';

  const pdfResult = generateOfficialOfferLetterPdfBuffer({
    offerReference,
    issueDate,
    validUntilDate,
    versionNo,
    employeeId: rec.employeeId,
    employeeName: rec.fullName,
    candidateEmail: rec.email,
    candidateMobile: rec.mobile,
    candidateAddress: rec.residentialAddress || '',
    designation: rec.designation,
    department: rec.department,
    branchName: rec.assignedBranchName,
    workLocation: rec.workLocation || rec.assignedBranchName,
    reportingManager: rec.reportingManagerName || 'Branch Manager / Head Office',
    employmentTypeLabel: empTypeLabel,
    joiningDate: rec.joiningDate,
    probationMonths: rec.probationMonths,
    noticePeriodDays: rec.noticePeriodDays,
    verificationUrl,
    verificationCode,
    company: companyConfigState,
    annexure: rec.salaryAnnexure,
    adminAuthorizedBy: rec.adminApprovedBy || triggerActor.uid,
    adminAuthorizedAt: rec.adminApprovedAt || nowIso,
  });

  const pdfStorageRef = `docs/vault/offer_letters/${rec.employeeId}/${pdfResult.fileName}`;

  const offer: BackendOfferLetterRecord = {
    id: offerId,
    onboardingId: rec.id,
    employeeId: rec.employeeId,
    employeeName: rec.fullName,
    candidateEmail: rec.email,
    branchId: rec.assignedBranchId,
    branchName: rec.assignedBranchName,
    department: rec.department,
    designation: rec.designation,
    reportingManager: rec.reportingManagerName || 'Branch Manager / Head Office',
    workLocation: rec.workLocation || rec.assignedBranchName,
    employmentType: empTypeLabel,
    joiningDate: rec.joiningDate,
    probationMonths: rec.probationMonths,
    noticePeriodDays: rec.noticePeriodDays,
    offerReference,
    versionNo,
    status: 'ISSUED',
    verificationToken: rawToken,
    verificationTokenHash: tokenHash,
    verificationCode,
    verificationUrl,
    salaryAnnexure: rec.salaryAnnexure,
    pdfFileName: pdfResult.fileName,
    pdfStorageRef,
    pdfSha256: pdfResult.sha256,
    pdfBase64: pdfResult.base64,
    emailDeliveryStatus: 'SENT',
    emailSentAt: nowIso,
    emailSubject: 'Official Offer of Employment — Golden Leaf Finance',
    adminAuthorizedBy: rec.adminApprovedBy || triggerActor.uid,
    adminAuthorizedAt: rec.adminApprovedAt || nowIso,
    issuedAt: nowIso,
    expiresAt: validUntilDate,
    createdAt: nowIso,
  };

  offerLettersStore.set(offer.id, offer);
  offerTokenIndex.set(tokenHash, offer.id);

  rec.activeOfferLetterId = offer.id;
  rec.offerLetterRef = offerReference;
  rec.onboardingStage = 'OFFER_ISSUED';
  rec.updatedAt = nowIso;

  appendOnboardingAudit(
    rec.adminApprovedBy || triggerActor.uid,
    'admin',
    rec.employeeId,
    forceRevisionReason ? 'REVISE_AND_REISSUE_OFFER_LETTER' : 'AUTO_GENERATE_AND_ISSUE_OFFER_LETTER',
    'SUCCESS',
    `Offer Letter ${offerReference} (v${versionNo}) generated under Admin authorization (${rec.adminApprovedBy}) and issued to ${rec.email}.${forceRevisionReason ? ` Reason: ${forceRevisionReason}` : ''}`,
    offerReference,
    { sha256: pdfResult.sha256, triggeredBy: triggerActor.uid, verificationCode }
  );

  return { generated: true, offer };
}

/**
 * STAGE 1 & 2: Admin creates employee onboarding record (non-Admin -> 403)
 */
export function createOnboardingEmployee(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    const actor = req.user;
    if (actor) {
      appendOnboardingAudit(
        actor.uid,
        actor.role,
        String(req.body?.employeeId || 'UNASSIGNED'),
        'UNAUTHORIZED_CREATE_EMPLOYEE',
        'BLOCKED',
        `Role [${actor.role}] attempted to create onboarding employee record and was rejected (403).`
      );
    }
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only authorized Admin users can create employees and start onboarding.',
    });
    return;
  }

  const body = req.body as Record<string, any>;
  const fullName = String(body.fullName || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const mobile = String(body.mobile || '').replace(/\D/g, '').slice(-10);
  const assignedBranchId = String(body.branchId || body.assignedBranchId || '').trim();
  const assignedBranchName = String(body.branchName || body.assignedBranchName || assignedBranchId).trim();
  const assignedRole = String(body.role || body.assignedRole || 'CRO').trim();
  const department = String(body.department || 'Operations').trim();
  const designation = String(body.designation || 'Customer Relationship Officer').trim();

  if (fullName.length < 2 || !email.includes('@') || mobile.length !== 10 || !assignedBranchId) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: fullName, valid email, 10-digit mobile, and assignedBranchId are required.',
    });
    return;
  }

  const requestedId = String(body.employeeId || '').trim().toUpperCase();
  if (requestedId && isBackendTokenRevoked({ employeeId: requestedId }).revoked) {
    appendOnboardingAudit(
      req.user.uid,
      req.user.role,
      requestedId,
      'BLOCK_RELIEVED_ID_REUSE',
      'BLOCKED',
      `Blocked reuse of relieved employee ID [${requestedId}] during onboarding.`
    );
    res.status(409).json({
      success: false,
      error: `409 Conflict: Relieved employee ID [${requestedId}] is permanently locked and cannot be reused.`,
    });
    return;
  }

  for (const existing of onboardingStore.values()) {
    if (requestedId && existing.employeeId.toLowerCase() === requestedId.toLowerCase()) {
      res.status(409).json({ success: false, error: `Duplicate Employee ID [${requestedId}] already exists.` });
      return;
    }
    if (
      existing.onboardingStage !== 'REVOKED' &&
      existing.onboardingStage !== 'OFFER_DECLINED' &&
      (existing.email.toLowerCase() === email || existing.mobile === mobile)
    ) {
      res.status(409).json({
        success: false,
        error: 'Duplicate email or mobile number detected in existing onboarding records.',
      });
      return;
    }
  }

  const employeeId = requestedId || nextEmployeeId();
  const nowIso = new Date().toISOString();
  const annexure = computeBackendAnnexureA({
    baseMonthly: Number(body.baseMonthly || 0),
    hraMonthly: body.hraMonthly,
    specialAllowanceMonthly: body.specialAllowance ?? body.specialAllowanceMonthly,
    conveyanceAllowanceMonthly: body.conveyanceAllowanceMonthly,
    otherAllowancesMonthly: body.otherAllowancesMonthly,
    variableIncentiveMonthly: body.variableIncentiveMonthly,
    pfApplicable: body.pfApplicable,
    esiApplicable: body.esiApplicable,
    ptMonthly: body.ptMonthly,
    salaryPaymentCycle: body.salaryPaymentCycle,
  });

  const rec: BackendOnboardingRecord = {
    id: `ONB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    employeeId,
    fullName,
    email,
    mobile,
    dob: body.dob ? String(body.dob) : undefined,
    gender: body.gender ? String(body.gender) : undefined,
    residentialAddress: body.residentialAddress || body.address || '',
    emergencyContactName: body.emergencyContactName ? String(body.emergencyContactName) : undefined,
    emergencyContactPhone: body.emergencyContactPhone ? String(body.emergencyContactPhone) : undefined,
    profilePhotoRef: body.profilePhotoRef ? String(body.profilePhotoRef) : undefined,
    assignedBranchId,
    assignedBranchName,
    department,
    designation,
    assignedRole,
    assignedPermissions: Array.isArray(body.assignedPermissions) ? body.assignedPermissions : [],
    reportingManagerId: body.reportingManagerId ? String(body.reportingManagerId) : undefined,
    reportingManagerName: String(body.reportingManagerName || body.reportingManager || 'Branch Manager'),
    employmentType: body.employmentType || 'full_time',
    workLocation: String(body.workLocation || assignedBranchName),
    shiftId: body.shiftId ? String(body.shiftId) : undefined,
    joiningDate: String(body.joiningDate || nowIso.slice(0, 10)),
    probationMonths: Number(body.probationMonths ?? 6),
    noticePeriodDays: Number(body.noticePeriodDays ?? 30),
    costCenter: String(body.costCenter || 'Operations'),
    salaryAnnexure: annexure,
    salaryApprovedBy: annexure.annualCtc > 0 ? req.user.uid : undefined,
    salaryApprovedAt: annexure.annualCtc > 0 ? nowIso : undefined,
    panNumber: body.panNumber ? String(body.panNumber).toUpperCase() : undefined,
    panVerified: false,
    aadhaarNumber: body.aadhaarNumber ? String(body.aadhaarNumber) : undefined,
    aadhaarVerified: false,
    bgvStatus: 'pending',
    kycVerified: false,
    bankAccountNumber: body.bankAccountNumber ? String(body.bankAccountNumber) : undefined,
    bankIfscCode: body.bankIfscCode ? String(body.bankIfscCode).toUpperCase() : undefined,
    bankName: body.bankName ? String(body.bankName) : undefined,
    bankVerified: false,
    joiningFormalitiesCompleted: false,
    onboardingStage: annexure.annualCtc > 0 ? 'SALARY_CONFIGURED' : 'ROLE_BRANCH_ASSIGNED',
    adminApproved: false,
    accountStatus: 'INACTIVE_ONBOARDING',
    createdBy: req.user.uid,
    createdByRole: req.user.role,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  onboardingStore.set(rec.id, rec);
  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    employeeId,
    'CREATE_ONBOARDING_EMPLOYEE',
    'SUCCESS',
    `Admin created onboarding employee ${fullName} (${employeeId}) for branch ${assignedBranchName} as ${designation} (${assignedRole}) in inactive onboarding state.`
  );

  res.status(201).json({ success: true, data: rec });
}

/**
 * STAGE 2: Admin assigns branch, department, designation, reporting manager, role & permissions
 */
export function assignOnboardingRoleAndBranch(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can assign employee roles, branches, or permissions.',
    });
    return;
  }

  const rec = onboardingStore.get(req.params.id);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Onboarding record not found.' });
    return;
  }

  const body = req.body as Record<string, any>;
  rec.assignedBranchId = String(body.branchId || body.assignedBranchId || rec.assignedBranchId);
  rec.assignedBranchName = String(body.branchName || body.assignedBranchName || rec.assignedBranchName);
  rec.department = String(body.department || rec.department);
  rec.designation = String(body.designation || rec.designation);
  rec.assignedRole = String(body.role || body.assignedRole || rec.assignedRole);
  if (Array.isArray(body.assignedPermissions)) rec.assignedPermissions = body.assignedPermissions;
  if (body.reportingManagerName || body.reportingManager) {
    rec.reportingManagerName = String(body.reportingManagerName || body.reportingManager);
  }
  if (body.workLocation) rec.workLocation = String(body.workLocation);
  if (body.shiftId) rec.shiftId = String(body.shiftId);
  rec.updatedAt = new Date().toISOString();

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    rec.employeeId,
    'ASSIGN_ROLE_AND_BRANCH',
    'SUCCESS',
    `Admin assigned ${rec.employeeId} to ${rec.assignedBranchName} (${rec.assignedRole} / ${rec.designation}).`
  );
  res.json({ success: true, data: rec });
}

/**
 * STAGE 4: Admin approves initial salary structure & employment terms (Annexure A)
 */
export function configureOnboardingSalaryTerms(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can approve initial salary structures and offer employment terms.',
    });
    return;
  }

  const rec = onboardingStore.get(req.params.id);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Onboarding record not found.' });
    return;
  }

  const body = req.body as Record<string, any>;
  rec.salaryAnnexure = computeBackendAnnexureA({
    baseMonthly: Number(body.baseMonthly ?? rec.salaryAnnexure.baseMonthly),
    hraMonthly: body.hraMonthly,
    specialAllowanceMonthly: body.specialAllowance ?? body.specialAllowanceMonthly,
    conveyanceAllowanceMonthly: body.conveyanceAllowanceMonthly,
    otherAllowancesMonthly: body.otherAllowancesMonthly,
    variableIncentiveMonthly: body.variableIncentiveMonthly,
    pfApplicable: body.pfApplicable,
    esiApplicable: body.esiApplicable,
    ptMonthly: body.ptMonthly,
    salaryPaymentCycle: body.salaryPaymentCycle,
  });
  if (body.joiningDate) rec.joiningDate = String(body.joiningDate);
  if (body.probationMonths !== undefined) rec.probationMonths = Number(body.probationMonths);
  if (body.noticePeriodDays !== undefined) rec.noticePeriodDays = Number(body.noticePeriodDays);

  const nowIso = new Date().toISOString();
  rec.salaryApprovedBy = req.user.uid;
  rec.salaryApprovedAt = nowIso;
  if (!rec.adminApproved) {
    rec.onboardingStage = 'SALARY_CONFIGURED';
  }
  rec.updatedAt = nowIso;

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    rec.employeeId,
    'APPROVE_INITIAL_SALARY_TERMS',
    'SUCCESS',
    `Admin approved initial salary terms (Annual CTC INR ${rec.salaryAnnexure.annualCtc}) for ${rec.employeeId}.`
  );
  res.json({ success: true, data: rec });
}

/**
 * STAGE 3: HR or Admin updates Digital KYC Vault & BGV verification.
 * NOTE: HR completing KYC NEVER independently triggers an offer unless recorded Admin approval already exists!
 */
export function updateOnboardingKycAndBgv(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || (!isBackendAdminRole(req.user.role) && !isNormalizedHR(req.user.role))) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin or HR can update KYC & Background Verification status.',
    });
    return;
  }

  const rec = onboardingStore.get(req.params.id);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Onboarding record not found.' });
    return;
  }

  const body = req.body as Record<string, any>;
  if (body.panNumber !== undefined) rec.panNumber = String(body.panNumber).toUpperCase();
  if (body.panVerified !== undefined) rec.panVerified = Boolean(body.panVerified);
  if (body.aadhaarNumber !== undefined) rec.aadhaarNumber = String(body.aadhaarNumber);
  if (body.aadhaarVerified !== undefined) rec.aadhaarVerified = Boolean(body.aadhaarVerified);
  if (body.bgvStatus) rec.bgvStatus = body.bgvStatus;
  if (body.bankAccountNumber !== undefined) rec.bankAccountNumber = String(body.bankAccountNumber);
  if (body.bankIfscCode !== undefined) rec.bankIfscCode = String(body.bankIfscCode).toUpperCase();
  if (body.bankName !== undefined) rec.bankName = String(body.bankName);
  if (body.bankVerified !== undefined) rec.bankVerified = Boolean(body.bankVerified);
  if (body.joiningFormalitiesCompleted !== undefined) {
    rec.joiningFormalitiesCompleted = Boolean(body.joiningFormalitiesCompleted);
  }

  const kycFullyVerified = Boolean(rec.panVerified && rec.aadhaarVerified && rec.bgvStatus === 'verified');
  const nowIso = new Date().toISOString();
  rec.kycVerified = kycFullyVerified;
  if (kycFullyVerified) {
    rec.kycVerifiedBy = req.user.uid;
    rec.kycVerifiedAt = nowIso;
    if (!rec.adminApproved && rec.onboardingStage === 'KYC_PENDING') {
      rec.onboardingStage = 'KYC_VERIFIED';
    }
  }
  rec.updatedAt = nowIso;

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    rec.employeeId,
    'UPDATE_KYC_AND_BGV',
    'SUCCESS',
    `KYC & BGV updated by ${req.user.role} (${req.user.uid}): bgv=${rec.bgvStatus}, panVerified=${rec.panVerified}, aadhaarVerified=${rec.aadhaarVerified}.`
  );

  // ONLY generate offer automatically if recorded Admin approval already exists
  let autoOfferResult: ReturnType<typeof executeAutomatedOfferGeneration> | null = null;
  if (rec.adminApproved && rec.adminApprovedBy) {
    autoOfferResult = executeAutomatedOfferGeneration(rec, {
      uid: req.user.uid,
      role: req.user.role,
    });
  }

  res.json({
    success: true,
    data: rec,
    offerGenerated: Boolean(autoOfferResult?.generated),
    offer: autoOfferResult?.offer || null,
    waitingReasons: autoOfferResult?.waitingReasons || (rec.adminApproved ? [] : ['Admin Onboarding Approval Required']),
  });
}

/**
 * STAGE 5, 6 & 7: Admin Approves Onboarding -> Automatic Offer Letter Generation & Issuance
 */
export function approveOnboardingAndGenerateOffer(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    if (req.user) {
      appendOnboardingAudit(
        req.user.uid,
        req.user.role,
        String(req.params.id),
        'UNAUTHORIZED_APPROVE_OFFER',
        'BLOCKED',
        `Role [${req.user.role}] attempted to approve onboarding / issue offer letter and was blocked (403).`
      );
    }
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin users can approve onboarding and authorize Official Offer Letter issuance.',
    });
    return;
  }

  const rec = onboardingStore.get(req.params.id);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Onboarding record not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  rec.adminApproved = true;
  rec.adminApprovedBy = req.user.uid;
  rec.adminApprovedAt = nowIso;
  rec.onboardingStage = 'ADMIN_APPROVED';
  rec.updatedAt = nowIso;

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    rec.employeeId,
    'ADMIN_APPROVE_ONBOARDING',
    'SUCCESS',
    `Admin (${req.user.uid}) approved onboarding & employment terms for ${rec.fullName} (${rec.employeeId}).`
  );

  const result = executeAutomatedOfferGeneration(rec, {
    uid: req.user.uid,
    role: req.user.role,
  });

  res.json({
    success: true,
    data: rec,
    offerGenerated: result.generated,
    offer: result.offer || null,
    waitingReasons: result.waitingReasons || [],
  });
}

/**
 * Admin revises an offer letter (marks previous version SUPERSEDED and issues new GLF/HR/OL/YYYY/####)
 */
export function reviseOfferLetter(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can revise an Official Offer Letter.',
    });
    return;
  }

  const offer = offerLettersStore.get(req.params.offerId);
  if (!offer) {
    res.status(404).json({ success: false, error: 'Offer letter not found.' });
    return;
  }
  const rec = onboardingStore.get(offer.onboardingId);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Linked onboarding record not found.' });
    return;
  }

  const body = req.body as Record<string, any>;
  if (body.designation) rec.designation = String(body.designation);
  if (body.department) rec.department = String(body.department);
  if (body.joiningDate) rec.joiningDate = String(body.joiningDate);
  if (body.probationMonths !== undefined) rec.probationMonths = Number(body.probationMonths);
  if (body.noticePeriodDays !== undefined) rec.noticePeriodDays = Number(body.noticePeriodDays);
  if (body.baseMonthly !== undefined) {
    rec.salaryAnnexure = computeBackendAnnexureA({
      baseMonthly: Number(body.baseMonthly),
      hraMonthly: body.hraMonthly,
      specialAllowanceMonthly: body.specialAllowance ?? body.specialAllowanceMonthly,
      conveyanceAllowanceMonthly: body.conveyanceAllowanceMonthly,
      otherAllowancesMonthly: body.otherAllowancesMonthly,
      variableIncentiveMonthly: body.variableIncentiveMonthly,
      pfApplicable: body.pfApplicable,
      esiApplicable: body.esiApplicable,
      ptMonthly: body.ptMonthly,
      salaryPaymentCycle: body.salaryPaymentCycle,
    });
  }

  const reason = String(body.reason || 'Admin terms revision').trim();
  const resGen = executeAutomatedOfferGeneration(
    rec,
    { uid: req.user.uid, role: req.user.role },
    reason
  );

  res.json({
    success: true,
    previousStatus: offer.status,
    newOffer: resGen.offer,
  });
}

/**
 * Admin revokes an Official Offer Letter & blocks activation
 */
export function revokeOfferLetter(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can revoke an Official Offer Letter.',
    });
    return;
  }

  const offer = offerLettersStore.get(req.params.offerId);
  if (!offer) {
    res.status(404).json({ success: false, error: 'Offer letter not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const reason = String(req.body?.reason || 'Revoked by Admin authority').trim();
  offer.status = 'REVOKED';
  offer.revokedAt = nowIso;
  offer.revokedBy = req.user.uid;
  offer.revokedReason = reason;

  const rec = onboardingStore.get(offer.onboardingId);
  if (rec) {
    rec.onboardingStage = 'REVOKED';
    rec.accountStatus = 'DISABLED';
    rec.updatedAt = nowIso;
  }

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    offer.employeeId,
    'REVOKE_OFFER_LETTER',
    'SUCCESS',
    `Admin revoked Offer Letter ${offer.offerReference}. Reason: ${reason}`,
    offer.offerReference
  );

  res.json({ success: true, data: offer });
}

/**
 * Admin resends Offer Letter email notification
 */
export function resendOfferLetterEmail(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can resend Official Offer Letters.',
    });
    return;
  }

  const offer = offerLettersStore.get(req.params.offerId);
  if (!offer) {
    res.status(404).json({ success: false, error: 'Offer letter not found.' });
    return;
  }
  if (offer.status === 'REVOKED' || offer.status === 'SUPERSEDED') {
    res.status(400).json({
      success: false,
      error: `Cannot resend an offer with status [${offer.status}].`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  offer.emailDeliveryStatus = 'SENT';
  offer.emailSentAt = nowIso;
  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    offer.employeeId,
    'RESEND_OFFER_EMAIL',
    'SUCCESS',
    `Admin resent Offer Letter ${offer.offerReference} to ${offer.candidateEmail}.`,
    offer.offerReference
  );
  res.json({ success: true, data: offer });
}

/**
 * STAGE 8: Employee views / accepts / declines / requests clarification on offer
 */
export function respondToOfferLetter(req: AuthenticatedRequest, res: Response): void {
  const tokenOrId = String(req.params.tokenOrId || '').trim();
  const action = String(req.body?.action || '').trim().toUpperCase(); // ACCEPT | DECLINE | CLARIFICATION
  const remarks = String(req.body?.remarks || '').trim();

  const hashed = hashToken(tokenOrId);
  const resolvedId = offerTokenIndex.get(hashed) || tokenOrId;
  const offer = offerLettersStore.get(resolvedId);
  if (!offer) {
    res.status(404).json({ success: false, error: 'Offer letter not found.' });
    return;
  }

  if (offer.status === 'REVOKED' || offer.status === 'SUPERSEDED') {
    res.status(400).json({
      success: false,
      error: `This offer letter is ${offer.status} and cannot be accepted.`,
    });
    return;
  }

  if (new Date(offer.expiresAt).getTime() < new Date().setUTCHours(0, 0, 0, 0)) {
    offer.status = 'EXPIRED';
    res.status(400).json({ success: false, error: 'This offer letter has expired.' });
    return;
  }

  // Ensure signed-in user matches candidate if req.user present (unless token proof matches)
  if (req.user && !offerTokenIndex.has(hashed)) {
    const uidMatch = req.user.uid.toLowerCase() === offer.employeeId.toLowerCase();
    if (!uidMatch && !isBackendAdminRole(req.user.role)) {
      res.status(403).json({
        success: false,
        error: '403 Forbidden: Candidates may only respond to their own issued offer letter.',
      });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  const rec = onboardingStore.get(offer.onboardingId);
  if (action === 'ACCEPT') {
    offer.status = 'ACCEPTED';
    offer.acceptedAt = nowIso;
    offer.candidateRemarks = remarks || 'Offer accepted via Employee Onboarding Portal';
    if (rec) {
      rec.onboardingStage = 'OFFER_ACCEPTED';
      rec.updatedAt = nowIso;
    }
  } else if (action === 'DECLINE') {
    offer.status = 'DECLINED';
    offer.declinedAt = nowIso;
    offer.candidateRemarks = remarks || 'Offer declined by candidate';
    if (rec) {
      rec.onboardingStage = 'OFFER_DECLINED';
      rec.updatedAt = nowIso;
    }
  } else if (action === 'CLARIFICATION') {
    offer.status = 'CLARIFICATION_REQUESTED';
    offer.clarificationRequestedAt = nowIso;
    offer.candidateRemarks = remarks || 'Clarification requested by candidate';
  } else {
    res.status(400).json({ success: false, error: 'Invalid response action. Use ACCEPT, DECLINE, or CLARIFICATION.' });
    return;
  }

  appendOnboardingAudit(
    req.user?.uid || offer.employeeId,
    req.user?.role || 'CANDIDATE',
    offer.employeeId,
    `OFFER_CANDIDATE_${action}`,
    'SUCCESS',
    `Candidate ${offer.employeeName} (${offer.employeeId}) marked offer ${offer.offerReference} as ${offer.status}. Operational modules remain locked until authorized activation.`,
    offer.offerReference
  );

  res.json({ success: true, data: offer, onboardingStage: rec?.onboardingStage });
}

/**
 * STAGE 10: Admin authorizes final employee login account activation
 */
export function activateOnboardedEmployee(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin can authorize new employee login account activation.',
    });
    return;
  }

  const rec = onboardingStore.get(req.params.id);
  if (!rec) {
    res.status(404).json({ success: false, error: 'Onboarding record not found.' });
    return;
  }

  if (isBackendTokenRevoked({ employeeId: rec.employeeId }).revoked) {
    res.status(403).json({
      success: false,
      error: `403 Forbidden: Relieved employee [${rec.employeeId}] cannot be reactivated via onboarding.`,
    });
    return;
  }

  const activeOffer = rec.activeOfferLetterId ? offerLettersStore.get(rec.activeOfferLetterId) : null;
  if (!rec.adminApproved || !activeOffer || activeOffer.status !== 'ACCEPTED') {
    res.status(400).json({
      success: false,
      error: 'Activation blocked: Employee requires Admin approval and an ACCEPTED Official Offer Letter.',
    });
    return;
  }

  if (!rec.kycVerified || rec.bgvStatus !== 'verified' || !rec.joiningFormalitiesCompleted) {
    res.status(400).json({
      success: false,
      error: 'Activation blocked: Mandatory KYC, BGV, and joining formalities must be completed before activation.',
    });
    return;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  if (rec.joiningDate > todayStr) {
    res.status(400).json({
      success: false,
      error: `Activation scheduled: Employee joining date [${rec.joiningDate}] has not arrived yet.`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  rec.activationAuthorizedBy = req.user.uid;
  rec.activationAuthorizedAt = nowIso;
  rec.accountActivatedAt = nowIso;
  rec.accountStatus = 'ACTIVE';
  rec.onboardingStage = 'ACTIVE';
  rec.updatedAt = nowIso;

  appendOnboardingAudit(
    req.user.uid,
    req.user.role,
    rec.employeeId,
    'ACTIVATE_EMPLOYEE_ACCOUNT',
    'SUCCESS',
    `Admin (${req.user.uid}) authorized activation for ${rec.fullName} (${rec.employeeId}) following offer acceptance (${activeOffer.offerReference}) and joining verification.`,
    activeOffer.offerReference
  );

  res.json({ success: true, data: rec });
}

/**
 * List onboarding records & offers (Admin + HR read tracking; no protected Admin records for non-Admin)
 */
export function listOnboardingRecords(req: AuthenticatedRequest, res: Response): void {
  const canRead = req.user && (isBackendAdminRole(req.user.role) || isNormalizedHR(req.user.role));
  if (!canRead) {
    res.status(403).json({ success: false, error: '403 Forbidden: Access denied.' });
    return;
  }
  const records = Array.from(onboardingStore.values()).filter((r) =>
    isBackendAdminRole(req.user?.role) ? true : r.assignedRole.toUpperCase() !== 'ADMIN'
  );
  res.json({ success: true, data: records });
}

export function listOfferLetters(req: AuthenticatedRequest, res: Response): void {
  const canRead = req.user && (isBackendAdminRole(req.user.role) || isNormalizedHR(req.user.role));
  if (!canRead) {
    res.status(403).json({ success: false, error: '403 Forbidden: Access denied.' });
    return;
  }
  const offers = Array.from(offerLettersStore.values()).map((o) => {
    const { pdfBase64: _omit, ...summary } = o;
    return summary;
  });
  res.json({ success: true, data: offers });
}

export function downloadOfferLetterPdf(req: AuthenticatedRequest, res: Response): void {
  const offer = offerLettersStore.get(req.params.offerId);
  if (!offer) {
    res.status(404).json({ success: false, error: 'Offer letter not found.' });
    return;
  }
  const isOwner = req.user && req.user.uid.toLowerCase() === offer.employeeId.toLowerCase();
  const isAuthorized = req.user && (isBackendAdminRole(req.user.role) || isNormalizedHR(req.user.role) || isOwner);
  if (!isAuthorized) {
    res.status(403).json({ success: false, error: '403 Forbidden: Access denied.' });
    return;
  }

  const pdfBytes = Buffer.from(offer.pdfBase64, 'base64');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${offer.pdfFileName}"`);
  res.send(pdfBytes);
}

/**
 * PUBLIC QR VERIFICATION ENDPOINT — Returns ONLY non-sensitive authenticity data!
 * Strictly excludes salary, Aadhaar, PAN, bank account, residential address, or password fields.
 */
export function verifyOfferLetterByToken(req: Request, res: Response): void {
  const rawToken = String(req.params.token || req.query.token || '').trim();
  if (!rawToken) {
    res.status(400).json({ success: false, verificationStatus: 'Not Found', error: 'Verification token missing.' });
    return;
  }

  const hashed = hashToken(rawToken);
  const offerId = offerTokenIndex.get(hashed);
  const offer = offerId ? offerLettersStore.get(offerId) : undefined;

  if (!offer) {
    res.json({
      success: true,
      verificationStatus: 'Not Found',
      message: 'No matching Official Offer Letter found for this verification token.',
    });
    return;
  }

  let verificationStatus: 'Valid' | 'Superseded' | 'Revoked' = 'Valid';
  if (offer.status === 'REVOKED') verificationStatus = 'Revoked';
  else if (offer.status === 'SUPERSEDED') verificationStatus = 'Superseded';

  appendOnboardingAudit(
    'PUBLIC_QR_VERIFIER',
    'PUBLIC',
    offer.employeeId,
    'QR_VERIFY_OFFER_LETTER',
    'SUCCESS',
    `Public QR verification checked ${offer.offerReference} -> ${verificationStatus}.`,
    offer.offerReference
  );

  // Strictly non-sensitive summary payload ONLY
  res.json({
    success: true,
    verificationStatus,
    offerReference: offer.offerReference,
    versionNo: offer.versionNo,
    employeeName: offer.employeeName,
    employeeId: offer.employeeId,
    designation: offer.designation,
    branchName: offer.branchName,
    issuedDate: offer.issuedAt.slice(0, 10),
    validUntilDate: offer.expiresAt,
    offerStatus: offer.status,
    supersededByReference: offer.supersededByReference || null,
    companyName: companyConfigState.companyName,
  });
}

export function listOnboardingAuditLogs(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || (!isBackendAdminRole(req.user.role) && !isNormalizedHR(req.user.role))) {
    res.status(403).json({ success: false, error: '403 Forbidden: Access denied.' });
    return;
  }
  res.json({ success: true, data: auditLogsStore.slice(0, 300) });
}

export function updateCompanySignatoryConfig(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({ success: false, error: '403 Forbidden: Only Admin can configure company signatory details.' });
    return;
  }
  companyConfigState = {
    ...companyConfigState,
    ...req.body,
  };
  res.json({ success: true, data: companyConfigState });
}
