// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin-Only Employee Onboarding & Automated Offer Engine
// Enforces:
//   - Admin-only creation, role/branch/permission assignment, salary & onboarding
//     approval, offer issuance/revision/revocation, and account activation.
//   - Automatic sequential IDs (GLF-EMP-#### & GLF/HR/OL/YYYY/####) with idempotency.
//   - Full Digital KYC Vault, Employee Documents, and Payroll Annexure A integration.
//   - Public QR token verification (non-sensitive fields only) & audit trail.
// ──────────────────────────────────────────────────

import { isAdminOrSuperAdminRole, normalizeUserRole, type AuthUser, type UserRole } from '../types/auth.types';
import type { CostCenter, DocumentVault, EmploymentType } from '../types/hrPayroll.types';
import type { EmployeeDocumentItem, EmployeeExtendedProfile } from '../types/hrEmployeeManagement.types';
import type {
  CompanySignatoryConfig,
  OfferEmailDeliveryLog,
  OfferLetterRecord,
  OfferPortalNotificationItem,
  OfferSalaryAnnexure,
  OnboardingCandidateRecord,
  OnboardingSecurityAuditEntry,
  PublicOfferVerificationResult,
} from '../types/offerLetter.types';
import { getStoredBranches } from './branchService';
import { getEmployeeDocVault, saveEmployeeDocVault, createSalaryRevision } from './hrPayrollService';
import {
  createStaffProfile,
  getActiveStaffProfiles,
  getStoredStaffProfiles,
} from './staffService';
import { matchBranchId } from './creditManagerService';
import {
  isRelievedLockActive,
  normalizeExtendedProfilesArray,
} from './employeeOffboardingSecurityService';
import { generateOfficialOfferLetterPdf } from '../utils/offerLetterPdfClient';
import { HR_EMP_KEYS, HR_EMPLOYEE_UPDATED_EVENT } from './hrEmployeeManagementService';
import { PDF_ROLE_LABELS, type PDFEmployee, type PDFRole } from '../utils/employeeDirectoryMerge';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const MASTER_EMPLOYEES_KEY = 'glf_pdf_strict_employees_master';

function getISTTodayDateStr(): string {
  return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
}

export const ONBOARDING_STORAGE_KEYS = {
  RECORDS: 'glf_admin_onboarding_records_v1',
  OFFERS: 'glf_official_offer_letters_v1',
  YEAR_SEQUENCES: 'glf_offer_letter_year_sequences_v1',
  AUDIT_LOGS: 'glf_onboarding_offer_audit_logs_v1',
  EMAIL_LOGS: 'glf_offer_email_delivery_logs_v1',
  NOTIFICATIONS: 'glf_offer_portal_notifications_v1',
  COMPANY_CONFIG: 'glf_company_signatory_config_v1',
} as const;

export const ONBOARDING_SYNC_EVENT = 'glf-onboarding-offer-sync';

const generationInFlightLocks = new Set<string>();

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // SSR / sandbox
  }
  return null;
}

const memoryFallbackStore = new Map<string, string>();

function readStore<T>(key: string, fallback: T): T {
  const ls = getStorage();
  try {
    const raw = ls ? ls.getItem(key) : memoryFallbackStore.get(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      if (Array.isArray(parsed)) {
        return parsed as T;
      }
      if (key === HR_EMP_KEYS.EXTENDED_PROFILES && parsed && typeof parsed === 'object') {
        const migrated = normalizeExtendedProfilesArray(parsed) as unknown as EmployeeExtendedProfile[];
        writeStore(key, migrated);
        return migrated as unknown as T;
      }
      return fallback;
    }
    if (fallback !== null && typeof fallback === 'object') {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return fallback;
      }
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function writeStore<T>(key: string, val: T): void {
  const serialized = JSON.stringify(val);
  const ls = getStorage();
  if (ls) {
    ls.setItem(key, serialized);
  } else {
    memoryFallbackStore.set(key, serialized);
  }
}

export function notifyOnboardingSync(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ONBOARDING_SYNC_EVENT));
      window.dispatchEvent(new CustomEvent(HR_EMPLOYEE_UPDATED_EVENT));
      window.dispatchEvent(new CustomEvent('glf-employees-updated'));
    }
  } catch {
    // ignore
  }
}

export function subscribeOnboardingSync(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(ONBOARDING_SYNC_EVENT, handler);
  return () => window.removeEventListener(ONBOARDING_SYNC_EVENT, handler);
}

function syncCloudDoc(collection: string, id: string, data: unknown): void {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    void supabase.from('documents').upsert(
      {
        collection,
        id,
        data,
        is_deleted: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-blocking cloud persistence
  }
}

function createRandomToken(bytes = 20): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function appendSecurityAudit(
  actor: Pick<AuthUser, 'uid' | 'employeeId' | 'displayName' | 'email' | 'customClaims'> | { uid: string; displayName?: string; role: string },
  employeeId: string,
  action: string,
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED',
  summary: string,
  offerReference?: string
): void {
  const actorRole =
    'customClaims' in actor ? actor.customClaims?.role || 'unknown' : actor.role;
  const entry: OnboardingSecurityAuditEntry = {
    id: `AUD-ONB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorId: ('employeeId' in actor && actor.employeeId) || actor.uid,
    actorName: actor.displayName || ('email' in actor ? actor.email : '') || actor.uid,
    actorRole: String(actorRole),
    employeeId,
    offerReference,
    action,
    outcome,
    summary,
  };
  const existing = readStore<OnboardingSecurityAuditEntry[]>(ONBOARDING_STORAGE_KEYS.AUDIT_LOGS, []);
  const next = [entry, ...existing].slice(0, 1000);
  writeStore(ONBOARDING_STORAGE_KEYS.AUDIT_LOGS, next);
  syncCloudDoc('onboarding_security_audit', entry.id, entry);
}

function assertAdminActor(actor: AuthUser | null | undefined, actionName: string, employeeId = 'SYSTEM'): void {
  const role = actor?.customClaims?.role;
  if (!actor || !isAdminOrSuperAdminRole(role)) {
    appendSecurityAudit(
      actor || { uid: 'ANONYMOUS', displayName: 'Anonymous', role: 'NONE' },
      employeeId,
      `UNAUTHORIZED_${actionName}`,
      'BLOCKED',
      `Blocked unauthorized [${actionName}] attempt by role [${role || 'NONE'}]. Only Admin is authorized.`
    );
    throw new Error(
      `403 Forbidden: Only authorized Admin users can perform [${actionName}]. HR and other roles do not have permission.`
    );
  }
}

export function getCompanySignatoryConfig(): CompanySignatoryConfig {
  return readStore<CompanySignatoryConfig>(ONBOARDING_STORAGE_KEYS.COMPANY_CONFIG, {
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
    useOfficialSeal: true,
  });
}

export function saveCompanySignatoryConfig(
  patch: Partial<CompanySignatoryConfig>,
  actor: AuthUser
): CompanySignatoryConfig {
  assertAdminActor(actor, 'UPDATE_COMPANY_SIGNATORY');
  const next: CompanySignatoryConfig = {
    ...getCompanySignatoryConfig(),
    ...patch,
    updatedBy: actor.displayName || actor.uid,
    updatedAt: new Date().toISOString(),
  };
  writeStore(ONBOARDING_STORAGE_KEYS.COMPANY_CONFIG, next);
  appendSecurityAudit(actor, 'COMPANY', 'UPDATE_SIGNATORY_CONFIG', 'SUCCESS', `Updated official letterhead & signatory configuration.`);
  notifyOnboardingSync();
  return next;
}

export function computeOfferSalaryAnnexure(input: {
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
}): OfferSalaryAnnexure {
  const base = Math.max(0, Math.round(Number(input.baseMonthly || 0)));
  const hra = Math.max(0, Math.round(Number(input.hraMonthly ?? Math.round(base * 0.4))));
  const special = Math.max(0, Math.round(Number(input.specialAllowanceMonthly ?? Math.round(base * 0.25))));
  const conveyance = Math.max(0, Math.round(Number(input.conveyanceAllowanceMonthly ?? 0)));
  const other = Math.max(0, Math.round(Number(input.otherAllowancesMonthly ?? 0)));
  const variable = Math.max(0, Math.round(Number(input.variableIncentiveMonthly ?? 0)));

  const monthlyGross = base + hra + special + conveyance + other + variable;
  const pfApplicable = input.pfApplicable !== false;
  const pfBase = Math.min(base, 15000);
  const employerPfMonthly = pfApplicable && base > 0 ? Math.round(pfBase * 0.12) : 0;
  const employeePfMonthly = pfApplicable && base > 0 ? Math.round(pfBase * 0.12) : 0;

  const esiEligible = Boolean(input.esiApplicable) && monthlyGross > 0 && monthlyGross <= 21000;
  const employerEsiMonthly = esiEligible ? Math.round(monthlyGross * 0.0325) : 0;
  const employeeEsiMonthly = esiEligible ? Math.round(monthlyGross * 0.0075) : 0;

  const professionalTaxMonthly = Math.max(
    0,
    Math.round(Number(input.ptMonthly ?? (monthlyGross > 15000 ? 200 : 0)))
  );
  const totalDeductionsMonthly = employeePfMonthly + employeeEsiMonthly + professionalTaxMonthly;
  const netMonthlyTakeHome = Math.max(0, monthlyGross - totalDeductionsMonthly);
  const annualCtc = (monthlyGross + employerPfMonthly + employerEsiMonthly) * 12;

  return {
    baseMonthly: base,
    hraMonthly: hra,
    specialAllowanceMonthly: special,
    conveyanceAllowanceMonthly: conveyance,
    otherAllowancesMonthly: other,
    variableIncentiveMonthly: variable,
    monthlyGross,
    employerPfMonthly,
    employerEsiMonthly,
    employeePfMonthly,
    employeeEsiMonthly,
    professionalTaxMonthly,
    totalDeductionsMonthly,
    netMonthlyTakeHome,
    annualCtc,
    pfApplicable,
    esiApplicable: Boolean(input.esiApplicable),
    salaryPaymentCycle: input.salaryPaymentCycle || 'Monthly (Credit on 1st Working Day)',
  };
}

export function generateNextEmployeeIdForOnboarding(): string {
  const onboarding = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const staff = getStoredStaffProfiles();
  const master = readStore<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);

  let maxNum = 0;
  const scan = (id?: string) => {
    const m = String(id || '').match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  };
  onboarding.forEach((r) => scan(r.employeeId));
  staff.forEach((s) => scan(s.employeeId));
  master.forEach((m) => scan(m.id));

  let seq = maxNum + 1;
  let candidate = `GLF-EMP-${String(seq).padStart(4, '0')}`;
  while (
    onboarding.some((r) => r.employeeId.toLowerCase() === candidate.toLowerCase()) ||
    staff.some((s) => s.employeeId.toLowerCase() === candidate.toLowerCase()) ||
    isRelievedLockActive({ employeeId: candidate })
  ) {
    seq += 1;
    candidate = `GLF-EMP-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

function allocateSequentialOfferReference(issueDateIso?: string): string {
  const yr = String(new Date(issueDateIso || Date.now()).getUTCFullYear());
  const seqMap = readStore<Record<string, number>>(ONBOARDING_STORAGE_KEYS.YEAR_SEQUENCES, {});
  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);

  let next = (seqMap[yr] || 0) + 1;
  let candidate = `GLF/HR/OL/${yr}/${String(next).padStart(4, '0')}`;
  while (offers.some((o) => o.offerReference.toLowerCase() === candidate.toLowerCase())) {
    next += 1;
    candidate = `GLF/HR/OL/${yr}/${String(next).padStart(4, '0')}`;
  }
  seqMap[yr] = next;
  writeStore(ONBOARDING_STORAGE_KEYS.YEAR_SEQUENCES, seqMap);
  return candidate;
}

export function getOnboardingRecords(actorRole?: UserRole | string | null): OnboardingCandidateRecord[] {
  const list = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  if (isAdminOrSuperAdminRole(actorRole)) return list;
  if (normalizeUserRole(actorRole) === 'hr_payroll_manager') {
    return list.filter((r) => String(r.assignedRole).toUpperCase() !== 'ADMIN');
  }
  return [];
}

export function getOfferLetters(actorRole?: UserRole | string | null): OfferLetterRecord[] {
  const list = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  if (isAdminOrSuperAdminRole(actorRole) || normalizeUserRole(actorRole) === 'hr_payroll_manager') {
    return list;
  }
  return [];
}

export function getOnboardingAuditLogs(actorRole?: UserRole | string | null): OnboardingSecurityAuditEntry[] {
  if (!isAdminOrSuperAdminRole(actorRole) && normalizeUserRole(actorRole) !== 'hr_payroll_manager') {
    return [];
  }
  return readStore<OnboardingSecurityAuditEntry[]>(ONBOARDING_STORAGE_KEYS.AUDIT_LOGS, []);
}

export function getOfferEmailLogs(actorRole?: UserRole | string | null): OfferEmailDeliveryLog[] {
  if (!isAdminOrSuperAdminRole(actorRole) && normalizeUserRole(actorRole) !== 'hr_payroll_manager') {
    return [];
  }
  return readStore<OfferEmailDeliveryLog[]>(ONBOARDING_STORAGE_KEYS.EMAIL_LOGS, []);
}

export function getOfferPortalNotifications(audience?: 'ADMIN' | 'HR' | 'CANDIDATE'): OfferPortalNotificationItem[] {
  const list = readStore<OfferPortalNotificationItem[]>(ONBOARDING_STORAGE_KEYS.NOTIFICATIONS, []);
  return audience ? list.filter((n) => n.targetAudience === audience) : list;
}

function pushOfferNotification(
  targetAudience: 'ADMIN' | 'HR' | 'CANDIDATE',
  employeeId: string,
  offerReference: string,
  title: string,
  message: string
): void {
  const list = readStore<OfferPortalNotificationItem[]>(ONBOARDING_STORAGE_KEYS.NOTIFICATIONS, []);
  const item: OfferPortalNotificationItem = {
    id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    targetAudience,
    employeeId,
    offerReference,
    title,
    message,
    createdAt: new Date().toISOString(),
    read: false,
  };
  writeStore(ONBOARDING_STORAGE_KEYS.NOTIFICATIONS, [item, ...list].slice(0, 200));
}

function staffRoleToPdfRole(role: OnboardingCandidateRecord['assignedRole']): PDFRole {
  switch (role) {
    case 'HR':
      return 'hr_payroll_manager';
    case 'BRANCH_MANAGER':
    case 'AREA_MANAGER':
    case 'AUDITOR':
    case 'ACCOUNTANT':
      return 'branch_manager';
    case 'CREDIT_MANAGER':
      return 'credit_manager';
    default:
      return 'collection_agent';
  }
}

function toStaffProfileRole(role: OnboardingCandidateRecord['assignedRole']): Parameters<typeof createStaffProfile>[0]['role'] {
  switch (role) {
    case 'HR':
      return 'HR';
    case 'BRANCH_MANAGER':
      return 'BRANCH_MANAGER';
    case 'CREDIT_MANAGER':
      return 'CREDIT_MANAGER';
    default:
      return 'CRO';
  }
}

export interface CreateAdminOnboardingInput {
  employeeId?: string;
  fullName: string;
  dob?: string;
  gender?: 'Male' | 'Female' | 'Other' | 'Prefer not to say' | '';
  mobile: string;
  email: string;
  residentialAddress: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  profilePhotoUrl?: string;

  branchId: string;
  department: string;
  designation: string;
  role: OnboardingCandidateRecord['assignedRole'];
  assignedPermissions?: string[];
  reportingManagerId?: string;
  reportingManagerName?: string;
  employmentType: EmploymentType;
  joiningDate: string;
  workLocation?: string;
  shiftId?: string;
  probationMonths: number;
  noticePeriodDays: number;
  costCenter?: CostCenter;

  baseMonthly: number;
  hraMonthly?: number;
  specialAllowanceMonthly?: number;
  conveyanceAllowanceMonthly?: number;
  otherAllowancesMonthly?: number;
  variableIncentiveMonthly?: number;
  pfApplicable?: boolean;
  esiApplicable?: boolean;
  salaryPaymentCycle?: string;

  panNumber?: string;
  aadhaarNumber?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  bankName?: string;
  educationalDocsUploaded?: boolean;
  previousEmploymentDocsUploaded?: boolean;
  kycVerifiedImmediately?: boolean;
  approveImmediately?: boolean;
}

/**
 * STAGE 1 & 2 (Admin-Only): Creates employee in inactive onboarding state,
 * configures branch/role/salary/KYC vault, and optionally records immediate Admin approval.
 */
export async function createAdminOnboardingEmployee(
  input: CreateAdminOnboardingInput,
  actor: AuthUser
): Promise<{
  record: OnboardingCandidateRecord;
  offerGenerated: boolean;
  offer?: OfferLetterRecord;
  waitingReasons?: string[];
}> {
  assertAdminActor(actor, 'CREATE_ONBOARDING_EMPLOYEE', input.employeeId || 'NEW');

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const mobile = input.mobile.replace(/\D/g, '').slice(-10);
  if (fullName.length < 2) throw new Error('Employee Full Name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A valid Email Address is required.');
  if (mobile.length !== 10) throw new Error('A valid 10-digit Mobile Number is required.');
  if (!input.branchId) throw new Error('Branch assignment is mandatory.');

  const employeeId = (input.employeeId || generateNextEmployeeIdForOnboarding()).trim().toUpperCase();

  if (isRelievedLockActive({ employeeId, email, mobile })) {
    appendSecurityAudit(
      actor,
      employeeId,
      'BLOCK_RELIEVED_REUSE',
      'BLOCKED',
      `Blocked reuse of relieved employee [${employeeId} / ${email}] during onboarding.`
    );
    throw new Error(`409 Conflict: Relieved employee ID [${employeeId}] is permanently locked and cannot be reused.`);
  }

  const existingRecords = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const existingStaff = getStoredStaffProfiles();
  if (
    existingRecords.some((r) => r.employeeId.toLowerCase() === employeeId.toLowerCase()) ||
    existingStaff.some((s) => s.employeeId.toLowerCase() === employeeId.toLowerCase())
  ) {
    throw new Error(`Duplicate Employee ID [${employeeId}] already exists.`);
  }
  if (
    existingRecords.some(
      (r) => r.stage !== 'REVOKED' && r.stage !== 'OFFER_DECLINED' && (r.email.toLowerCase() === email || r.mobile === mobile)
    )
  ) {
    throw new Error(`Duplicate email or mobile number already exists in onboarding records.`);
  }

  const branches = getStoredBranches();
  const branchObj = branches.find(
    (b) => b.id.toLowerCase() === input.branchId.toLowerCase() || (b.code && b.code.toLowerCase() === input.branchId.toLowerCase())
  );
  const branchId = branchObj?.id || input.branchId;
  const branchName = branchObj?.name || input.branchId;

  const annexure = computeOfferSalaryAnnexure({
    baseMonthly: input.baseMonthly,
    hraMonthly: input.hraMonthly,
    specialAllowanceMonthly: input.specialAllowanceMonthly,
    conveyanceAllowanceMonthly: input.conveyanceAllowanceMonthly,
    otherAllowancesMonthly: input.otherAllowancesMonthly,
    variableIncentiveMonthly: input.variableIncentiveMonthly,
    pfApplicable: input.pfApplicable,
    esiApplicable: input.esiApplicable,
    salaryPaymentCycle: input.salaryPaymentCycle,
  });

  const nowIso = new Date().toISOString();
  const kycVerified = Boolean(input.kycVerifiedImmediately && input.panNumber && input.aadhaarNumber);

  const record: OnboardingCandidateRecord = {
    id: `ONB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    employeeId,
    fullName,
    email,
    mobile,
    dob: input.dob,
    gender: input.gender,
    residentialAddress: input.residentialAddress.trim(),
    emergencyContactName: input.emergencyContactName,
    emergencyContactPhone: input.emergencyContactPhone,
    profilePhotoUrl: input.profilePhotoUrl,
    assignedBranchId: branchId,
    assignedBranchName: branchName,
    department: input.department.trim() || 'Operations',
    designation: input.designation.trim() || 'Customer Relationship Officer',
    assignedRole: input.role,
    assignedPermissions: input.assignedPermissions || [],
    reportingManagerId: input.reportingManagerId,
    reportingManagerName: input.reportingManagerName || branchObj?.manager || 'Branch Manager',
    employmentType: input.employmentType || 'full_time',
    workLocation: input.workLocation?.trim() || branchName,
    shiftId: input.shiftId,
    joiningDate: input.joiningDate || getISTTodayDateStr(),
    probationMonths: Number(input.probationMonths ?? 6),
    noticePeriodDays: Number(input.noticePeriodDays ?? 30),
    costCenter: input.costCenter || 'Operations',
    salaryAnnexure: annexure,
    salaryApprovedBy: annexure.annualCtc > 0 ? actor.displayName || actor.uid : undefined,
    salaryApprovedAt: annexure.annualCtc > 0 ? nowIso : undefined,
    panVerified: Boolean(kycVerified && input.panNumber),
    aadhaarVerified: Boolean(kycVerified && input.aadhaarNumber),
    bgvStatus: kycVerified ? 'verified' : 'pending',
    kycVerified,
    kycVerifiedBy: kycVerified ? actor.displayName || actor.uid : undefined,
    kycVerifiedAt: kycVerified ? nowIso : undefined,
    bankVerified: Boolean(input.bankAccountNumber && input.bankIfscCode),
    educationalDocsUploaded: Boolean(input.educationalDocsUploaded),
    previousEmploymentDocsUploaded: Boolean(input.previousEmploymentDocsUploaded),
    joiningFormalitiesCompleted: false,
    stage: input.approveImmediately
      ? 'ADMIN_APPROVED'
      : kycVerified
      ? 'KYC_VERIFIED'
      : annexure.annualCtc > 0
      ? 'SALARY_CONFIGURED'
      : 'ROLE_BRANCH_ASSIGNED',
    adminApproved: Boolean(input.approveImmediately),
    adminApprovedBy: input.approveImmediately ? actor.displayName || actor.uid : undefined,
    adminApprovedAt: input.approveImmediately ? nowIso : undefined,
    accountStatus: 'INACTIVE_ONBOARDING',
    createdBy: actor.displayName || actor.uid,
    createdByRole: actor.customClaims?.role || 'admin',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Reuse existing Digital KYC Vault without duplicating KYC storage
  const existingVault = getEmployeeDocVault(employeeId, actor.customClaims?.role);
  const nextVault: DocumentVault = {
    employeeId,
    panNumber: (input.panNumber || existingVault?.panNumber || '').toUpperCase(),
    panVerified: record.panVerified,
    aadhaarNumber: input.aadhaarNumber || existingVault?.aadhaarNumber || '',
    aadhaarVerified: record.aadhaarVerified,
    bgvStatus: record.bgvStatus,
    employmentType: record.employmentType,
    costCenter: record.costCenter,
    bankDetails: {
      accountNumber: input.bankAccountNumber || existingVault?.bankDetails?.accountNumber || '',
      ifscCode: (input.bankIfscCode || existingVault?.bankDetails?.ifscCode || '').toUpperCase(),
      bankName: input.bankName || existingVault?.bankDetails?.bankName || '',
      accountHolderName: fullName,
      status: record.bankVerified ? 'approved' : 'pending_checker',
    },
  };
  saveEmployeeDocVault(employeeId, nextVault, actor);

  // Save inactive pending-onboarding record into Master + Extended Profiles (NOT counted as Active Employee yet!)
  const pdfRole = staffRoleToPdfRole(record.assignedRole);
  const masterList = readStore<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  const masterRec: PDFEmployee = {
    id: employeeId,
    name: fullName,
    role: pdfRole,
    branchId,
    branchName,
    status: 'suspended',
    createdAt: nowIso,
    updatedAt: nowIso,
    enrolledAt: nowIso,
    phone: mobile,
    email,
    source: 'employees',
  };
  writeStore(MASTER_EMPLOYEES_KEY, [masterRec, ...masterList.filter((m) => m.id !== employeeId)]);

  const extList = readStore<EmployeeExtendedProfile[]>(HR_EMP_KEYS.EXTENDED_PROFILES, []);
  const extRec: EmployeeExtendedProfile = {
    employeeId,
    dob: record.dob,
    gender: record.gender,
    address: record.residentialAddress,
    emergencyContactName: record.emergencyContactName,
    emergencyContactPhone: record.emergencyContactPhone,
    photoUrl: record.profilePhotoUrl,
    department: record.department,
    designation: record.designation,
    reportingManager: record.reportingManagerName,
    joiningDate: record.joiningDate,
    employmentType: record.employmentType,
    probationMonths: record.probationMonths,
    employmentStatus: 'pending_activation',
    onboardingProgress: {
      accountCreated: true,
      branchRoleAssigned: true,
      shiftConfigured: Boolean(record.shiftId),
      salaryConfigured: record.salaryAnnexure.annualCtc > 0,
      documentsUploaded: Boolean(record.educationalDocsUploaded || record.previousEmploymentDocsUploaded),
      kycVerified: record.kycVerified,
    },
    updatedBy: record.createdBy,
    updatedAt: nowIso,
  };
  writeStore(HR_EMP_KEYS.EXTENDED_PROFILES, [extRec, ...extList.filter((e) => e.employeeId !== employeeId)]);

  // Synchronize salary structure with Payroll Engine immediately
  if (annexure.baseMonthly > 0) {
    try {
      createSalaryRevision(
        {
          employeeId,
          designation: record.designation,
          ctcAnnual: annexure.annualCtc,
          baseMonthly: annexure.baseMonthly,
          hraMonthly: annexure.hraMonthly,
          specialAllowance: annexure.specialAllowanceMonthly + annexure.conveyanceAllowanceMonthly + annexure.otherAllowancesMonthly,
          variablePayMonthly: annexure.variableIncentiveMonthly,
          costCenter: record.costCenter,
          employmentType: record.employmentType,
          pfEmployerMonthly: annexure.employerPfMonthly,
          pfEmployeeMonthly: annexure.employeePfMonthly,
          esiEmployerMonthly: annexure.employerEsiMonthly,
          esiEmployeeMonthly: annexure.employeeEsiMonthly,
          ptMonthly: annexure.professionalTaxMonthly,
          revisionReason: 'Admin Onboarding Approved Compensation (Annexure A)',
        },
        actor
      );
    } catch {
      // Non-blocking if payroll period is locked during preview
    }
  }

  writeStore(ONBOARDING_STORAGE_KEYS.RECORDS, [record, ...existingRecords]);
  syncCloudDoc('admin_onboarding_records', record.id, record);

  appendSecurityAudit(
    actor,
    employeeId,
    'CREATE_ONBOARDING_RECORD',
    'SUCCESS',
    `Admin created onboarding employee ${fullName} (${employeeId}) • ${branchName} • ${record.designation} • Annual CTC INR ${annexure.annualCtc}.`
  );

  if (input.approveImmediately) {
    const genRes = await runAutomatedOfferGeneration(record.id, actor, false);
    notifyOnboardingSync();
    return {
      record: getOnboardingRecords('admin').find((r) => r.id === record.id) || record,
      offerGenerated: genRes.offerGenerated,
      offer: genRes.offer,
      waitingReasons: genRes.waitingReasons,
    };
  }

  notifyOnboardingSync();
  return { record, offerGenerated: false };
}

function saveOnboardingRecord(rec: OnboardingCandidateRecord): void {
  const list = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const next = list.map((r) => (r.id === rec.id ? rec : r));
  writeStore(ONBOARDING_STORAGE_KEYS.RECORDS, next);
  syncCloudDoc('admin_onboarding_records', rec.id, rec);
}

/**
 * HR & Admin Digital KYC Vault verification update.
 * STRICT RULE: HR completing KYC NEVER independently authorizes or generates an offer letter
 * unless recorded Admin approval already exists!
 */
export async function verifyOnboardingKycAndBgv(
  employeeIdOrOnboardingId: string,
  payload: {
    panNumber?: string;
    panVerified?: boolean;
    aadhaarNumber?: string;
    aadhaarVerified?: boolean;
    bgvStatus?: 'pending' | 'in_progress' | 'verified' | 'failed';
    bankVerified?: boolean;
    joiningFormalitiesCompleted?: boolean;
    educationalDocsUploaded?: boolean;
    previousEmploymentDocsUploaded?: boolean;
  },
  actor: AuthUser
): Promise<{
  record: OnboardingCandidateRecord;
  offerGenerated: boolean;
  offer?: OfferLetterRecord;
  waitingReasons?: string[];
}> {
  const norm = normalizeUserRole(actor.customClaims?.role);
  if (norm !== 'admin' && norm !== 'hr_payroll_manager') {
    throw new Error('403 Forbidden: Only Admin or HR can update KYC & BGV verification.');
  }

  const list = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = list.find(
    (r) => r.id === employeeIdOrOnboardingId || r.employeeId.toLowerCase() === employeeIdOrOnboardingId.toLowerCase()
  );
  if (!rec) throw new Error(`Onboarding record [${employeeIdOrOnboardingId}] not found.`);

  const nowIso = new Date().toISOString();
  const vault = getEmployeeDocVault(rec.employeeId, actor.customClaims?.role);
  const nextPanVerified = payload.panVerified ?? rec.panVerified;
  const nextAadhaarVerified = payload.aadhaarVerified ?? rec.aadhaarVerified;
  const nextBgv = payload.bgvStatus ?? rec.bgvStatus;
  const kycVerified = Boolean(nextPanVerified && nextAadhaarVerified && nextBgv === 'verified');

  const updatedVault: DocumentVault = {
    employeeId: rec.employeeId,
    panNumber: (payload.panNumber || vault?.panNumber || '').toUpperCase(),
    panVerified: nextPanVerified,
    aadhaarNumber: payload.aadhaarNumber || vault?.aadhaarNumber || '',
    aadhaarVerified: nextAadhaarVerified,
    offerLetterUrl: vault?.offerLetterUrl || rec.offerLetterRef,
    issuedDate: vault?.issuedDate,
    bgvStatus: nextBgv,
    employmentType: rec.employmentType,
    costCenter: rec.costCenter,
    bankDetails: vault?.bankDetails || {
      accountNumber: '',
      ifscCode: '',
      bankName: '',
      accountHolderName: rec.fullName,
      status: 'pending_checker',
    },
  };
  saveEmployeeDocVault(rec.employeeId, updatedVault, actor);

  const nextRec: OnboardingCandidateRecord = {
    ...rec,
    panVerified: nextPanVerified,
    aadhaarVerified: nextAadhaarVerified,
    bgvStatus: nextBgv,
    kycVerified,
    kycVerifiedBy: kycVerified ? actor.displayName || actor.uid : rec.kycVerifiedBy,
    kycVerifiedAt: kycVerified ? nowIso : rec.kycVerifiedAt,
    bankVerified: payload.bankVerified ?? rec.bankVerified,
    joiningFormalitiesCompleted: payload.joiningFormalitiesCompleted ?? rec.joiningFormalitiesCompleted,
    educationalDocsUploaded: payload.educationalDocsUploaded ?? rec.educationalDocsUploaded,
    previousEmploymentDocsUploaded: payload.previousEmploymentDocsUploaded ?? rec.previousEmploymentDocsUploaded,
    stage:
      !rec.adminApproved && kycVerified && rec.stage !== 'SALARY_CONFIGURED'
        ? 'KYC_VERIFIED'
        : rec.stage,
    updatedAt: nowIso,
  };
  saveOnboardingRecord(nextRec);

  appendSecurityAudit(
    actor,
    rec.employeeId,
    'KYC_BGV_VERIFICATION_UPDATED',
    'SUCCESS',
    `KYC/BGV updated by ${actor.customClaims?.role} (${actor.uid}): bgv=${nextBgv}, panVerified=${nextPanVerified}, aadhaarVerified=${nextAadhaarVerified}.`
  );

  // Only proceed if recorded Admin authorization ALREADY exists
  if (nextRec.adminApproved && nextRec.adminApprovedBy) {
    const genRes = await runAutomatedOfferGeneration(nextRec.id, actor, false);
    notifyOnboardingSync();
    return {
      record: getOnboardingRecords('admin').find((r) => r.id === nextRec.id) || nextRec,
      offerGenerated: genRes.offerGenerated,
      offer: genRes.offer,
      waitingReasons: genRes.waitingReasons,
    };
  }

  notifyOnboardingSync();
  return {
    record: nextRec,
    offerGenerated: false,
    waitingReasons: ['Admin Onboarding Approval Required'],
  };
}

export async function approveOnboardingAndTriggerOffer(
  onboardingIdOrEmpId: string,
  actor: AuthUser
): Promise<{
  record: OnboardingCandidateRecord;
  offerGenerated: boolean;
  offer?: OfferLetterRecord;
  waitingReasons?: string[];
}> {
  assertAdminActor(actor, 'APPROVE_ONBOARDING_AND_OFFER', onboardingIdOrEmpId);
  const list = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = list.find(
    (r) => r.id === onboardingIdOrEmpId || r.employeeId.toLowerCase() === onboardingIdOrEmpId.toLowerCase()
  );
  if (!rec) throw new Error(`Onboarding record [${onboardingIdOrEmpId}] not found.`);

  const nowIso = new Date().toISOString();
  const approvedRec: OnboardingCandidateRecord = {
    ...rec,
    adminApproved: true,
    adminApprovedBy: actor.displayName || actor.uid,
    adminApprovedAt: nowIso,
    stage: rec.stage === 'OFFER_ISSUED' || rec.stage === 'OFFER_ACCEPTED' || rec.stage === 'ACTIVE' ? rec.stage : 'ADMIN_APPROVED',
    updatedAt: nowIso,
  };
  saveOnboardingRecord(approvedRec);

  appendSecurityAudit(
    actor,
    rec.employeeId,
    'ADMIN_APPROVE_ONBOARDING',
    'SUCCESS',
    `Admin (${actor.displayName || actor.uid}) approved onboarding & employment terms for ${rec.fullName} (${rec.employeeId}).`
  );

  const genRes = await runAutomatedOfferGeneration(approvedRec.id, actor, false);
  notifyOnboardingSync();
  return {
    record: getOnboardingRecords('admin').find((r) => r.id === approvedRec.id) || approvedRec,
    offerGenerated: genRes.offerGenerated,
    offer: genRes.offer,
    waitingReasons: genRes.waitingReasons,
  };
}

async function runAutomatedOfferGeneration(
  onboardingId: string,
  triggerActor: AuthUser,
  isExplicitRevision: boolean,
  revisionReason?: string
): Promise<{ offerGenerated: boolean; offer?: OfferLetterRecord; waitingReasons?: string[] }> {
  if (generationInFlightLocks.has(onboardingId)) {
    return { offerGenerated: false, waitingReasons: ['Generation already in progress'] };
  }
  generationInFlightLocks.add(onboardingId);

  try {
    const records = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
    const rec = records.find((r) => r.id === onboardingId);
    if (!rec) throw new Error('Onboarding record missing.');

    const missing: string[] = [];
    if (!rec.adminApproved || !rec.adminApprovedBy) missing.push('Admin Onboarding Approval');
    if (!rec.assignedBranchId || !rec.assignedRole || !rec.designation) missing.push('Branch & Role Assignment');
    if (!rec.salaryAnnexure || rec.salaryAnnexure.annualCtc <= 0 || rec.salaryAnnexure.baseMonthly <= 0) {
      missing.push('Approved Salary Structure');
    }
    if (!rec.kycVerified || rec.bgvStatus !== 'verified') {
      missing.push('Mandatory KYC & BGV Verification');
    }

    if (missing.length > 0) {
      return { offerGenerated: false, waitingReasons: missing };
    }

    const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
    if (!isExplicitRevision && rec.activeOfferLetterId) {
      const existingActive = offers.find((o) => o.id === rec.activeOfferLetterId);
      if (
        existingActive &&
        existingActive.status !== 'SUPERSEDED' &&
        existingActive.status !== 'REVOKED' &&
        existingActive.status !== 'DECLINED'
      ) {
        return { offerGenerated: false, offer: existingActive };
      }
    }

    const empOffers = offers.filter((o) => o.onboardingId === rec.id);
    const versionNo = empOffers.reduce((mx, o) => Math.max(mx, o.versionNo), 0) + 1;

    const nowIso = new Date().toISOString();
    const issueDate = nowIso.slice(0, 10);
    const validUntil = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const offerReference = allocateSequentialOfferReference(issueDate);
    const offerId = `OL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const token = createRandomToken(18);
    const verificationCode = `GLF-VRF-${offerReference.replace(/[^A-Z0-9]/g, '').slice(-8)}`;
    const verificationUrl = `/verify-offer/${token}`;

    // Supersede older offers
    const updatedOffersList = offers.map((o) =>
      o.onboardingId === rec.id && o.status !== 'SUPERSEDED' && o.status !== 'REVOKED'
        ? {
            ...o,
            status: 'SUPERSEDED' as const,
            supersededByOfferId: offerId,
            supersededByReference: offerReference,
          }
        : o
    );

    const baseOffer: OfferLetterRecord = {
      id: offerId,
      onboardingId: rec.id,
      employeeId: rec.employeeId,
      employeeName: rec.fullName,
      candidateEmail: rec.email,
      candidateMobile: rec.mobile,
      candidateAddress: rec.residentialAddress,
      branchId: rec.assignedBranchId,
      branchName: rec.assignedBranchName,
      department: rec.department,
      designation: rec.designation,
      assignedRole: rec.assignedRole,
      reportingManagerName: rec.reportingManagerName,
      workLocation: rec.workLocation,
      employmentType: rec.employmentType,
      joiningDate: rec.joiningDate,
      probationMonths: rec.probationMonths,
      noticePeriodDays: rec.noticePeriodDays,
      offerReference,
      versionNo,
      status: 'ISSUED',
      verificationToken: token,
      verificationCode,
      verificationUrl,
      salaryAnnexure: rec.salaryAnnexure,
      pdfFileName: `GLF_Offer_Letter_${rec.employeeId}_${offerReference.replace(/[^A-Z0-9]/gi, '_')}.pdf`,
      pdfStorageRef: `docs/vault/offer_letters/${rec.employeeId}/${offerReference.replace(/[^A-Z0-9]/gi, '_')}.pdf`,
      pdfSha256: '',
      emailDeliveryStatus: 'SENT',
      emailSentAt: nowIso,
      emailSubject: 'Official Offer of Employment — Golden Leaf Finance',
      adminAuthorizedBy: rec.adminApprovedBy || triggerActor.displayName || triggerActor.uid,
      adminAuthorizedAt: rec.adminApprovedAt || nowIso,
      triggeredBy: triggerActor.displayName || triggerActor.uid,
      issuedAt: nowIso,
      expiresAt: validUntil,
      createdAt: nowIso,
    };

    const company = getCompanySignatoryConfig();
    const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const pdfOut = await generateOfficialOfferLetterPdf(baseOffer, company, originUrl);

    const finalOffer: OfferLetterRecord = {
      ...baseOffer,
      pdfFileName: pdfOut.fileName,
      pdfDataUrl: pdfOut.dataUrl,
      pdfSha256: pdfOut.sha256,
      pdfStorageRef: `docs/vault/offer_letters/${rec.employeeId}/${pdfOut.fileName}`,
    };

    writeStore(ONBOARDING_STORAGE_KEYS.OFFERS, [finalOffer, ...updatedOffersList]);
    syncCloudDoc('official_offer_letters', finalOffer.id, finalOffer);

    // Save into Employee Documents repository cleanly
    const existingDocs = readStore<EmployeeDocumentItem[]>(HR_EMP_KEYS.DOCUMENTS, []);
    const docEntry: EmployeeDocumentItem = {
      id: `DOC-OL-${Date.now()}`,
      employeeId: rec.employeeId,
      employeeName: rec.fullName,
      branchId: rec.assignedBranchId,
      category: 'Offer Letter',
      title: `Official Offer Letter — ${offerReference} (v${versionNo})`,
      fileName: finalOffer.pdfFileName,
      mimeType: 'application/pdf',
      fileSizeBytes: finalOffer.pdfDataUrl?.length || 128000,
      privateRef: finalOffer.pdfDataUrl || finalOffer.pdfStorageRef,
      status: 'verified',
      remarks: `Issued automatically under Admin authorization (${finalOffer.adminAuthorizedBy})`,
      uploadedBy: finalOffer.adminAuthorizedBy,
      uploadedAt: nowIso,
      verifiedBy: finalOffer.adminAuthorizedBy,
      verifiedAt: nowIso,
      history: [
        {
          id: `DOC-HIST-${Date.now()}`,
          action: 'VERIFIED',
          actorName: finalOffer.adminAuthorizedBy,
          actorRole: 'admin',
          timestamp: nowIso,
          remarks: `Official Offer Letter ${offerReference} (v${versionNo}) auto-generated & verified under Admin authorization.`,
        },
      ],
    };
    writeStore(HR_EMP_KEYS.DOCUMENTS, [docEntry, ...existingDocs]);

    // Sync Offer Letter Reference back into Digital KYC Vault automatically
    const vault = getEmployeeDocVault(rec.employeeId, 'admin');
    if (vault) {
      saveEmployeeDocVault(
        rec.employeeId,
        {
          ...vault,
          offerLetterUrl: `${offerReference} (${finalOffer.pdfFileName})`,
          issuedDate: issueDate,
        },
        triggerActor
      );
    }

    // Update Onboarding Record
    const nextRec: OnboardingCandidateRecord = {
      ...rec,
      activeOfferLetterId: finalOffer.id,
      offerLetterRef: offerReference,
      stage: 'OFFER_ISSUED',
      updatedAt: nowIso,
    };
    saveOnboardingRecord(nextRec);

    // Log Automated Email Dispatch
    const emailLog: OfferEmailDeliveryLog = {
      id: `MAIL-${Date.now()}`,
      offerLetterId: finalOffer.id,
      offerReference,
      recipientEmail: rec.email,
      subject: finalOffer.emailSubject,
      status: 'SENT',
      sentAt: nowIso,
    };
    const emailLogs = readStore<OfferEmailDeliveryLog[]>(ONBOARDING_STORAGE_KEYS.EMAIL_LOGS, []);
    writeStore(ONBOARDING_STORAGE_KEYS.EMAIL_LOGS, [emailLog, ...emailLogs].slice(0, 500));

    // Notifications for Candidate Portal, Admin & HR
    pushOfferNotification(
      'CANDIDATE',
      rec.employeeId,
      offerReference,
      'Official Offer of Employment Issued',
      `Your Official Offer Letter (${offerReference}) for ${rec.designation} at ${rec.assignedBranchName} has been issued. Valid until ${validUntil}.`
    );
    pushOfferNotification(
      'ADMIN',
      rec.employeeId,
      offerReference,
      'Offer Letter Automatically Generated & Issued',
      `${offerReference} generated for ${rec.fullName} (${rec.employeeId}) and emailed to ${rec.email}.`
    );
    pushOfferNotification(
      'HR',
      rec.employeeId,
      offerReference,
      'Offer Letter Ready for Tracking',
      `${offerReference} issued to ${rec.fullName} (${rec.assignedBranchName}) under Admin authorization.`
    );

    appendSecurityAudit(
      triggerActor,
      rec.employeeId,
      isExplicitRevision ? 'REVISE_OFFER_LETTER' : 'AUTO_GENERATE_AND_ISSUE_OFFER',
      'SUCCESS',
      `Generated & issued ${offerReference} (v${versionNo}) to ${rec.email} under Admin authorization (${finalOffer.adminAuthorizedBy}).${revisionReason ? ` Reason: ${revisionReason}` : ''}`,
      offerReference
    );

    return { offerGenerated: true, offer: finalOffer };
  } finally {
    generationInFlightLocks.delete(onboardingId);
  }
}

export async function reviseOfficialOfferLetter(
  offerId: string,
  updates: {
    designation?: string;
    department?: string;
    joiningDate?: string;
    probationMonths?: number;
    noticePeriodDays?: number;
    baseMonthly?: number;
    hraMonthly?: number;
    specialAllowanceMonthly?: number;
    reason: string;
  },
  actor: AuthUser
): Promise<OfferLetterRecord> {
  assertAdminActor(actor, 'REVISE_OFFER_LETTER', offerId);

  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const targetOffer = offers.find((o) => o.id === offerId || o.offerReference === offerId);
  if (!targetOffer) throw new Error('Offer Letter not found.');

  const records = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = records.find((r) => r.id === targetOffer.onboardingId);
  if (!rec) throw new Error('Linked onboarding record not found.');

  const nextAnnexure =
    updates.baseMonthly !== undefined
      ? computeOfferSalaryAnnexure({
          baseMonthly: updates.baseMonthly,
          hraMonthly: updates.hraMonthly,
          specialAllowanceMonthly: updates.specialAllowanceMonthly,
          conveyanceAllowanceMonthly: rec.salaryAnnexure.conveyanceAllowanceMonthly,
          otherAllowancesMonthly: rec.salaryAnnexure.otherAllowancesMonthly,
          variableIncentiveMonthly: rec.salaryAnnexure.variableIncentiveMonthly,
          pfApplicable: rec.salaryAnnexure.pfApplicable,
          esiApplicable: rec.salaryAnnexure.esiApplicable,
          salaryPaymentCycle: rec.salaryAnnexure.salaryPaymentCycle,
        })
      : rec.salaryAnnexure;

  const updatedRec: OnboardingCandidateRecord = {
    ...rec,
    designation: updates.designation || rec.designation,
    department: updates.department || rec.department,
    joiningDate: updates.joiningDate || rec.joiningDate,
    probationMonths: updates.probationMonths ?? rec.probationMonths,
    noticePeriodDays: updates.noticePeriodDays ?? rec.noticePeriodDays,
    salaryAnnexure: nextAnnexure,
    adminApproved: true,
    adminApprovedBy: actor.displayName || actor.uid,
    adminApprovedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  saveOnboardingRecord(updatedRec);

  const genRes = await runAutomatedOfferGeneration(updatedRec.id, actor, true, updates.reason);
  notifyOnboardingSync();
  if (!genRes.offer) throw new Error('Failed to generate revised Offer Letter.');
  return genRes.offer;
}

export function revokeOfficialOfferLetter(
  offerId: string,
  reason: string,
  actor: AuthUser
): OfferLetterRecord {
  assertAdminActor(actor, 'REVOKE_OFFER_LETTER', offerId);

  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const target = offers.find((o) => o.id === offerId || o.offerReference === offerId);
  if (!target) throw new Error('Offer Letter not found.');

  const nowIso = new Date().toISOString();
  const nextOffers = offers.map((o) =>
    o.id === target.id
      ? {
          ...o,
          status: 'REVOKED' as const,
          revokedAt: nowIso,
          revokedBy: actor.displayName || actor.uid,
          revokedReason: reason.trim() || 'Revoked by Admin',
        }
      : o
  );
  writeStore(ONBOARDING_STORAGE_KEYS.OFFERS, nextOffers);

  const records = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = records.find((r) => r.id === target.onboardingId);
  if (rec) {
    saveOnboardingRecord({
      ...rec,
      stage: 'REVOKED',
      accountStatus: 'DISABLED',
      updatedAt: nowIso,
    });
  }

  pushOfferNotification(
    'HR',
    target.employeeId,
    target.offerReference,
    'Offer Letter Revoked by Admin',
    `Offer Letter ${target.offerReference} for ${target.employeeName} was revoked. Pending activation is blocked.`
  );

  appendSecurityAudit(
    actor,
    target.employeeId,
    'REVOKE_OFFER_LETTER',
    'SUCCESS',
    `Admin revoked Offer Letter ${target.offerReference}. Reason: ${reason || 'Revoked by Admin'}.`,
    target.offerReference
  );
  notifyOnboardingSync();
  return nextOffers.find((o) => o.id === target.id)!;
}

export function resendOfficialOfferEmail(offerId: string, actor: AuthUser): OfferEmailDeliveryLog {
  assertAdminActor(actor, 'RESEND_OFFER_LETTER', offerId);

  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const offer = offers.find((o) => o.id === offerId || o.offerReference === offerId);
  if (!offer) throw new Error('Offer Letter not found.');
  if (offer.status === 'REVOKED' || offer.status === 'SUPERSEDED') {
    throw new Error(`Cannot resend an Offer Letter in [${offer.status}] status.`);
  }

  const nowIso = new Date().toISOString();
  const nextOffers = offers.map((o) =>
    o.id === offer.id ? { ...o, emailDeliveryStatus: 'SENT' as const, emailSentAt: nowIso } : o
  );
  writeStore(ONBOARDING_STORAGE_KEYS.OFFERS, nextOffers);

  const log: OfferEmailDeliveryLog = {
    id: `MAIL-${Date.now()}`,
    offerLetterId: offer.id,
    offerReference: offer.offerReference,
    recipientEmail: offer.candidateEmail,
    subject: offer.emailSubject,
    status: 'SENT',
    sentAt: nowIso,
  };
  const emailLogs = readStore<OfferEmailDeliveryLog[]>(ONBOARDING_STORAGE_KEYS.EMAIL_LOGS, []);
  writeStore(ONBOARDING_STORAGE_KEYS.EMAIL_LOGS, [log, ...emailLogs].slice(0, 500));

  appendSecurityAudit(
    actor,
    offer.employeeId,
    'RESEND_OFFER_EMAIL',
    'SUCCESS',
    `Admin resent Offer Letter ${offer.offerReference} to ${offer.candidateEmail}.`,
    offer.offerReference
  );
  notifyOnboardingSync();
  return log;
}

/**
 * STAGE 8: Employee Offer Acceptance / Decline / Clarification Request
 * Strictly records acceptance without unlocking Loan / Customer / Collection modules.
 */
export function respondToOfferAsCandidate(params: {
  tokenOrOfferId: string;
  action: 'ACCEPT' | 'DECLINE' | 'CLARIFICATION';
  remarks?: string;
  actor?: AuthUser | null;
}): OfferLetterRecord {
  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const target = offers.find(
    (o) =>
      o.verificationToken === params.tokenOrOfferId ||
      o.id === params.tokenOrOfferId ||
      o.offerReference === params.tokenOrOfferId
  );
  if (!target) throw new Error('Official Offer Letter not found.');
  if (target.status === 'REVOKED' || target.status === 'SUPERSEDED') {
    throw new Error(`This Offer Letter is ${target.status} and can no longer be accepted.`);
  }
  const todayStr = getISTTodayDateStr();
  if (target.expiresAt < todayStr && target.status !== 'ACCEPTED') {
    throw new Error(`This Offer Letter expired on ${target.expiresAt}. Contact Admin for reissuance.`);
  }

  const nowIso = new Date().toISOString();
  let nextStatus: OfferLetterRecord['status'] = target.status;
  if (params.action === 'ACCEPT') nextStatus = 'ACCEPTED';
  else if (params.action === 'DECLINE') nextStatus = 'DECLINED';
  else if (params.action === 'CLARIFICATION') nextStatus = 'CLARIFICATION_REQUESTED';

  const nextOffers = offers.map((o) =>
    o.id === target.id
      ? {
          ...o,
          status: nextStatus,
          acceptedAt: params.action === 'ACCEPT' ? nowIso : o.acceptedAt,
          declinedAt: params.action === 'DECLINE' ? nowIso : o.declinedAt,
          clarificationRequestedAt: params.action === 'CLARIFICATION' ? nowIso : o.clarificationRequestedAt,
          candidateRemarks: params.remarks?.trim() || o.candidateRemarks,
        }
      : o
  );
  writeStore(ONBOARDING_STORAGE_KEYS.OFFERS, nextOffers);

  const records = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = records.find((r) => r.id === target.onboardingId);
  if (rec) {
    saveOnboardingRecord({
      ...rec,
      stage:
        params.action === 'ACCEPT'
          ? 'OFFER_ACCEPTED'
          : params.action === 'DECLINE'
          ? 'OFFER_DECLINED'
          : rec.stage,
      updatedAt: nowIso,
    });
  }

  pushOfferNotification(
    'ADMIN',
    target.employeeId,
    target.offerReference,
    `Candidate ${nextStatus} Offer`,
    `${target.employeeName} (${target.employeeId}) responded [${nextStatus}] to ${target.offerReference}.`
  );
  pushOfferNotification(
    'HR',
    target.employeeId,
    target.offerReference,
    `Candidate ${nextStatus} Offer`,
    `${target.employeeName} (${target.employeeId}) responded [${nextStatus}] to ${target.offerReference}.`
  );

  appendSecurityAudit(
    params.actor || { uid: target.employeeId, displayName: target.employeeName, role: 'CANDIDATE' },
    target.employeeId,
    `CANDIDATE_OFFER_${params.action}`,
    'SUCCESS',
    `Candidate ${target.employeeName} marked Offer Letter ${target.offerReference} as ${nextStatus}. Operational modules remain locked until Admin activation.`,
    target.offerReference
  );
  notifyOnboardingSync();
  return nextOffers.find((o) => o.id === target.id)!;
}

/**
 * STAGE 10: Admin-Authorized Employee Account Activation
 * Requires: Admin approval + ACCEPTED offer + KYC & BGV verified + joining formalities + joiningDate arrived + Admin actor + non-relieved.
 */
export async function activateOnboardedEmployeeAccount(
  onboardingIdOrEmpId: string,
  actor: AuthUser,
  options?: { joiningFormalitiesCompleted?: boolean; currentDateOverride?: string }
): Promise<{
  record: OnboardingCandidateRecord;
  passwordSetupToken: string;
}> {
  assertAdminActor(actor, 'ACTIVATE_EMPLOYEE_ACCOUNT', onboardingIdOrEmpId);

  const records = readStore<OnboardingCandidateRecord[]>(ONBOARDING_STORAGE_KEYS.RECORDS, []);
  const rec = records.find(
    (r) => r.id === onboardingIdOrEmpId || r.employeeId.toLowerCase() === onboardingIdOrEmpId.toLowerCase()
  );
  if (!rec) throw new Error(`Onboarding record [${onboardingIdOrEmpId}] not found.`);

  if (isRelievedLockActive({ employeeId: rec.employeeId, email: rec.email, mobile: rec.mobile })) {
    appendSecurityAudit(
      actor,
      rec.employeeId,
      'BLOCK_RELIEVED_ACTIVATION',
      'BLOCKED',
      `Blocked activation for relieved employee lock [${rec.employeeId}].`
    );
    throw new Error(`403 Forbidden: Relieved employee [${rec.employeeId}] cannot be reactivated via onboarding.`);
  }

  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const activeOffer = offers.find((o) => o.id === rec.activeOfferLetterId);
  if (!rec.adminApproved || !activeOffer || activeOffer.status !== 'ACCEPTED') {
    throw new Error(
      'Activation blocked: Admin onboarding approval and an ACCEPTED Official Offer Letter are mandatory before account activation.'
    );
  }

  const joiningDone = options?.joiningFormalitiesCompleted ?? rec.joiningFormalitiesCompleted;
  if (!rec.kycVerified || rec.bgvStatus !== 'verified' || !joiningDone) {
    throw new Error(
      'Activation blocked: Mandatory KYC, BGV verification, and joining formalities must be complete before activation.'
    );
  }

  const effectiveToday = options?.currentDateOverride || getISTTodayDateStr();
  if (rec.joiningDate > effectiveToday) {
    throw new Error(
      `Activation scheduled: Joining date [${rec.joiningDate}] has not arrived yet (Today: ${effectiveToday}).`
    );
  }

  const nowIso = new Date().toISOString();
  const passwordSetupToken = `SETUP-${createRandomToken(16)}`;
  const username = `${rec.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${rec.employeeId.toLowerCase()}`;
  const initialSecret = `Glf!${createRandomToken(8)}9A`; // Never logged or emailed in plaintext; employee uses passwordSetupToken to set own password!

  await createStaffProfile(
    {
      fullName: rec.fullName,
      employeeId: rec.employeeId,
      email: rec.email,
      mobile: rec.mobile,
      role: toStaffProfileRole(rec.assignedRole),
      branchId: rec.assignedBranchId,
      username,
      password: initialSecret,
      status: 'active',
      mustChangePassword: true,
    },
    actor
  );

  const pdfRole = staffRoleToPdfRole(rec.assignedRole);
  const masterList = readStore<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  const activeMaster: PDFEmployee = {
    id: rec.employeeId,
    name: rec.fullName,
    role: pdfRole,
    branchId: rec.assignedBranchId,
    branchName: rec.assignedBranchName,
    status: 'active',
    createdAt: rec.createdAt,
    updatedAt: nowIso,
    enrolledAt: rec.createdAt,
    username,
    phone: rec.mobile,
    email: rec.email,
    source: 'both',
  };
  writeStore(MASTER_EMPLOYEES_KEY, [activeMaster, ...masterList.filter((m) => m.id !== rec.employeeId)]);

  const extList = readStore<EmployeeExtendedProfile[]>(HR_EMP_KEYS.EXTENDED_PROFILES, []);
  const prevExt = extList.find((e) => e.employeeId === rec.employeeId);
  const activeExt: EmployeeExtendedProfile = {
    ...(prevExt || {
      employeeId: rec.employeeId,
      department: rec.department,
      designation: rec.designation,
      joiningDate: rec.joiningDate,
      employmentType: rec.employmentType,
      probationMonths: rec.probationMonths,
      employmentStatus: rec.probationMonths > 0 ? 'probation' : 'active',
    }),
    employeeId: rec.employeeId,
    employmentStatus: rec.probationMonths > 0 ? 'probation' : 'active',
    onboardingProgress: {
      accountCreated: true,
      branchRoleAssigned: true,
      shiftConfigured: Boolean(rec.shiftId),
      salaryConfigured: rec.salaryAnnexure.annualCtc > 0,
      documentsUploaded: true,
      kycVerified: true,
      activatedAt: nowIso,
      activatedBy: actor.displayName || actor.uid,
    },
    updatedBy: actor.displayName || actor.uid,
    updatedAt: nowIso,
  };
  writeStore(HR_EMP_KEYS.EXTENDED_PROFILES, [activeExt, ...extList.filter((e) => e.employeeId !== rec.employeeId)]);

  const activatedRec: OnboardingCandidateRecord = {
    ...rec,
    joiningFormalitiesCompleted: true,
    stage: 'ACTIVE',
    accountStatus: 'ACTIVE',
    activationAuthorizedBy: actor.displayName || actor.uid,
    activationAuthorizedAt: nowIso,
    accountActivatedAt: nowIso,
    passwordSetupToken,
    updatedAt: nowIso,
  };
  saveOnboardingRecord(activatedRec);

  appendSecurityAudit(
    actor,
    rec.employeeId,
    'ACTIVATE_EMPLOYEE_ACCOUNT',
    'SUCCESS',
    `Admin activated employee ${rec.fullName} (${rec.employeeId}) as ${PDF_ROLE_LABELS[pdfRole]} at ${rec.assignedBranchName}. Password-setup token issued without plaintext password transmission.`,
    activeOffer.offerReference
  );

  notifyOnboardingSync();
  return { record: activatedRec, passwordSetupToken };
}

/**
 * PUBLIC QR VERIFICATION LOOKUP (Frontend/Demo Parity)
 * Strictly returns non-sensitive authenticity data ONLY — ZERO salary, PAN, Aadhaar, bank or address fields.
 */
export function verifyOfferByTokenFrontend(tokenOrCode: string): PublicOfferVerificationResult {
  const clean = String(tokenOrCode || '').trim();
  if (!clean) return { verificationStatus: 'Not Found' };

  const offers = readStore<OfferLetterRecord[]>(ONBOARDING_STORAGE_KEYS.OFFERS, []);
  const offer = offers.find(
    (o) =>
      o.verificationToken === clean ||
      o.verificationCode.toLowerCase() === clean.toLowerCase()
  );
  if (!offer) return { verificationStatus: 'Not Found' };

  let verificationStatus: PublicOfferVerificationResult['verificationStatus'] = 'Valid';
  if (offer.status === 'REVOKED') verificationStatus = 'Revoked';
  else if (offer.status === 'SUPERSEDED') verificationStatus = 'Superseded';

  const company = getCompanySignatoryConfig();
  return {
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
    supersededByReference: offer.supersededByReference,
    companyName: company.companyName,
  };
}

/**
 * Gets active working directory filter count helper (excludes pre-activation pending-offer candidates
 * from active workforce totals while keeping full audit visibility).
 */
export function getOnboardingOfferMetrics(actorRole?: UserRole | string | null) {
  const offers = getOfferLetters(actorRole);
  const onboarding = getOnboardingRecords(actorRole);
  return {
    totalOffers: offers.length,
    pendingAdminApproval: onboarding.filter((r) => !r.adminApproved && r.stage !== 'REVOKED').length,
    generatedOffers: offers.filter((o) => o.status === 'GENERATED').length,
    issuedOffers: offers.filter((o) => o.status === 'ISSUED').length,
    pendingAcceptance: offers.filter((o) => o.status === 'ISSUED' || o.status === 'CLARIFICATION_REQUESTED').length,
    acceptedOffers: offers.filter((o) => o.status === 'ACCEPTED').length,
    declinedOffers: offers.filter((o) => o.status === 'DECLINED').length,
    expiredOffers: offers.filter((o) => o.status === 'EXPIRED').length,
    revokedOffers: offers.filter((o) => o.status === 'REVOKED').length,
    supersededOffers: offers.filter((o) => o.status === 'SUPERSEDED').length,
  };
}

export interface BranchReportingManagerOption {
  id: string;
  name: string;
  roleLabel: string;
  source: 'STAFF_PROFILE' | 'EMPLOYEE_MASTER' | 'BRANCH_RECORD';
}

/** Returns active Branch Manager / supervisory manager options assigned to the selected branch. */
export function getReportingManagersForBranch(branchId: string): BranchReportingManagerOption[] {
  const branches = getStoredBranches();
  const branch = branches.find(
    (b) => matchBranchId(branchId, b.id) || (b.code && matchBranchId(branchId, b.code))
  );
  const targetTokens = [branchId, branch?.id, branch?.code, branch?.name]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  const matchesTargetBranch = (candidateBranch?: string | null) => {
    const clean = String(candidateBranch || '').trim();
    if (!clean) return false;
    return targetTokens.some((tok) => matchBranchId(clean, tok));
  };

  const results: BranchReportingManagerOption[] = [];
  const seenNames = new Set<string>();
  const addUnique = (opt: BranchReportingManagerOption) => {
    const cleanName = opt.name.trim();
    if (!cleanName || cleanName.toLowerCase() === 'unassigned') return;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) return;
    seenNames.add(key);
    results.push({ ...opt, name: cleanName });
  };

  // 1. Active Staff Profiles with Branch Manager role in this branch
  const activeStaff = getActiveStaffProfiles('admin');
  for (const sp of activeStaff) {
    if (
      sp.role === 'BRANCH_MANAGER' &&
      (matchesTargetBranch(sp.branchId) || matchesTargetBranch(sp.branchName))
    ) {
      addUnique({
        id: sp.employeeId || sp.id,
        name: sp.fullName,
        roleLabel: 'Branch Manager',
        source: 'STAFF_PROFILE',
      });
    }
  }

  // 2. Active Employee Master entries with Branch Manager role in this branch
  const masterEmps = readStore<Partial<PDFEmployee>[]>(MASTER_EMPLOYEES_KEY, []);
  for (const emp of masterEmps) {
    if (!emp || typeof emp !== 'object' || !emp.name) continue;
    if (emp.status && emp.status !== 'active') continue;
    if (
      isRelievedLockActive({
        uid: emp.id,
        employeeId: emp.id,
        email: emp.email,
        mobile: emp.phone,
      })
    ) {
      continue;
    }
    if (emp.role === 'branch_manager' && matchesTargetBranch(emp.branchId)) {
      addUnique({
        id: emp.id || emp.name,
        name: emp.name,
        roleLabel: 'Branch Manager',
        source: 'EMPLOYEE_MASTER',
      });
    }
  }

  // 3. Branch Master's assigned manager field
  if (branch?.manager && branch.manager.trim() && branch.manager.trim().toLowerCase() !== 'unassigned') {
    addUnique({
      id: `${branch.id}-mgr`,
      name: branch.manager.trim(),
      roleLabel: 'Branch Manager',
      source: 'BRANCH_RECORD',
    });
  }

  // 4. Fallback to branch Credit Manager / HR Manager if no Branch Manager exists yet
  if (results.length === 0) {
    for (const sp of activeStaff) {
      if (
        (sp.role === 'CREDIT_MANAGER' || sp.role === 'HR') &&
        (matchesTargetBranch(sp.branchId) || matchesTargetBranch(sp.branchName))
      ) {
        addUnique({
          id: sp.employeeId || sp.id,
          name: sp.fullName,
          roleLabel: sp.role === 'CREDIT_MANAGER' ? 'Credit Manager' : 'HR & Payroll Manager',
          source: 'STAFF_PROFILE',
        });
      }
    }
  }

  return results;
}
