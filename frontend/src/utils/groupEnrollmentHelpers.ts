// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — GROUP ENROLLMENT & MEMBER ROSTER HELPERS
// Pure utilities for resolving enrolled members inside any Collection Group,
// assigning sequential member numbers (1, 2, 3, ...), filtering by status, and
// hydrating the Customer Enrollment form on "Modify".
// ──────────────────────────────────────────────────

import type {
  BranchCollectionGroup,
  MonitoredCustomer,
} from '../services/monitoringDataService';
import type { ClientData } from '../services/clientService';
import type { CreditApplicant } from '../services/creditManagerService';

export type GroupMemberStatusFilter = 'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED';

export interface EnrolledGroupMember {
  slotId: string; // 1, 2, 3, ...
  clientId: string;
  accountId: string;
  clientName: string;
  spouseOrGuardian: string;
  phone: string;
  nomineeName: string;
  nomineePhone: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  requestedAmount: number;
  fullFormData?: Record<string, any>;
  kycData?: Record<string, any>;
  monitoredCustomer?: MonitoredCustomer;
  creditApplicant?: CreditApplicant;
}

function norm(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

export function extractGroupCode(rawGroupValue?: string | null): string {
  const clean = (rawGroupValue || '').trim();
  if (!clean) return '';
  const parenMatch = /^([A-Z0-9_-]+)\s*\(/i.exec(clean);
  if (parenMatch) return parenMatch[1].trim().toUpperCase();
  const dashMatch = /^([A-Z0-9_-]+)\s*[-—]\s*/i.exec(clean);
  if (dashMatch) return dashMatch[1].trim().toUpperCase();
  return clean;
}

function matchesGroupRecord(
  group: Pick<BranchCollectionGroup, 'id' | 'name'>,
  candidateGroupId?: string | null,
  candidateGroupName?: string | null,
  candidateCenterName?: string | null
): boolean {
  const gId = norm(group.id);
  const gName = norm(group.name);
  const formattedParens = `${gId} (${gName})`;
  const formattedDash = `${gId} - ${gName}`;

  const tokens = [candidateGroupId, candidateGroupName, candidateCenterName]
    .map(norm)
    .filter(Boolean);

  for (const t of tokens) {
    if (
      t === gId ||
      t === gName ||
      t === formattedParens ||
      t === formattedDash ||
      (gId && extractGroupCode(t).toLowerCase() === gId) ||
      (gName && t.includes(`(${gName})`))
    ) {
      return true;
    }
  }
  return false;
}

function resolveMemberStatus(
  applicant?: CreditApplicant,
  customer?: MonitoredCustomer
): 'APPROVED' | 'PENDING' | 'REJECTED' {
  if (applicant) {
    if (
      applicant.branchManagerApprovalStatus === 'Rejected' ||
      applicant.finalApprovalStatus === 'Rejected'
    ) {
      return 'REJECTED';
    }
    if (
      applicant.branchManagerApprovalStatus === 'Approved' ||
      applicant.finalApprovalStatus === 'Approved'
    ) {
      return 'APPROVED';
    }
    return 'PENDING';
  }
  if (customer) {
    if (customer.kycStatus === 'Rejected') return 'REJECTED';
    if (customer.status === 'Active' && customer.kycStatus === 'Verified') return 'APPROVED';
  }
  return 'PENDING';
}

export function getEnrolledMembersForGroup(
  group: Pick<BranchCollectionGroup, 'id' | 'name'> | null | undefined,
  sources: {
    clients: ClientData[];
    customers: MonitoredCustomer[];
    applicants: CreditApplicant[];
  },
  statusFilter: GroupMemberStatusFilter = 'ALL'
): EnrolledGroupMember[] {
  if (!group) return [];

  const clientById = new Map<string, ClientData>();
  for (const c of sources.clients) {
    if (!c || c.isDeleted) continue;
    const id = (c.id || c.formData?.clientId || '').trim();
    if (id && !clientById.has(id)) clientById.set(id, c);
  }

  const applicantByCustomerId = new Map<string, CreditApplicant>();
  for (const app of sources.applicants) {
    if (!app || !app.customerId) continue;
    if (!applicantByCustomerId.has(app.customerId)) {
      applicantByCustomerId.set(app.customerId, app);
    }
  }

  const customerById = new Map<string, MonitoredCustomer>();
  for (const cust of sources.customers) {
    if (!cust || !cust.id) continue;
    if (!customerById.has(cust.id)) {
      customerById.set(cust.id, cust);
    }
  }

  // Collect all matching client IDs across clients, monitored customers, and credit applicants
  const matchedIds = new Set<string>();

  for (const [id, c] of clientById.entries()) {
    if (
      matchesGroupRecord(
        group,
        c.formData?.groupCode || c.formData?.groupId,
        c.formData?.groupName || c.formData?.groupId,
        c.formData?.centerName
      )
    ) {
      matchedIds.add(id);
    }
  }

  for (const [id, cust] of customerById.entries()) {
    if (matchesGroupRecord(group, cust.groupId, cust.groupName, cust.centerName)) {
      matchedIds.add(id);
    }
  }

  for (const [custId, app] of applicantByCustomerId.entries()) {
    if (matchesGroupRecord(group, undefined, app.groupName, app.centerName)) {
      matchedIds.add(custId);
    }
  }

  const assembled: Omit<EnrolledGroupMember, 'slotId'>[] = [];

  for (const id of matchedIds) {
    const client = clientById.get(id);
    const customer = customerById.get(id);
    const applicant = applicantByCustomerId.get(id);

    const f = client?.formData || {};
    const name = (
      f.fullName ||
      customer?.name ||
      applicant?.customerName ||
      id
    ).trim();
    const spouseOrGuardian = (
      f.guardianName ||
      (customer as any)?.spouseName ||
      applicant?.fatherOrSpouseName ||
      customer?.nomineeName ||
      ''
    ).trim();
    const phone = (f.phone || customer?.phone || applicant?.phone || '—').trim();
    const nomineeName = (f.nomineeName || customer?.nomineeName || applicant?.nomineeName || '').trim();
    const nomineePhone = (f.nomineePhone || customer?.nomineePhone || '').trim();
    const status = resolveMemberStatus(applicant, customer);
    const requestedAmount = Number(
      f.requestedAmount || applicant?.loanAmount || customer?.activeLoanAmount || 0
    );

    assembled.push({
      clientId: id,
      accountId: customer?.activeLoanId || applicant?.id || id,
      clientName: name,
      spouseOrGuardian,
      phone,
      nomineeName,
      nomineePhone,
      status,
      requestedAmount,
      fullFormData: client?.formData,
      kycData: client?.kycData,
      monitoredCustomer: customer,
      creditApplicant: applicant,
    });
  }

  assembled.sort((a, b) =>
    a.clientName.localeCompare(b.clientName, 'en', { sensitivity: 'base' })
  );

  // Assign sequential member numbers (1, 2, 3...) before filtering by status so numbers stay stable
  const withSlots: EnrolledGroupMember[] = assembled.map((item, idx) => ({
    ...item,
    slotId: String(idx + 1),
  }));

  if (statusFilter === 'ALL') return withSlots;
  return withSlots.filter((m) => m.status === statusFilter);
}

/**
 * Hydrates CustomerRegistrationPage form state from an existing enrolled member
 * when the officer clicks "Modify" in the Group Members Roster.
 */
export function buildEnrollmentFormPatchFromMember(
  member: EnrolledGroupMember,
  group: Pick<BranchCollectionGroup, 'id' | 'name' | 'branchId'>
): Record<string, any> {
  const f = member.fullFormData || {};
  const c = member.monitoredCustomer;
  const a = member.creditApplicant;
  const formattedGroup = `${group.id} (${group.name})`;

  return {
    clientId: member.clientId,
    fullName: f.fullName || c?.name || a?.customerName || member.clientName || '',
    guardianName: f.guardianName || a?.fatherOrSpouseName || member.spouseOrGuardian || '',
    phone: f.phone || c?.phone || a?.phone || '',
    alternatePhone: f.alternatePhone || a?.alternatePhone || '',
    email: f.email || '',
    dob: f.dob || '',
    age: f.age ? String(f.age) : '',
    gender: f.gender || '',
    maritalStatus: f.maritalStatus || '',
    occupation: f.occupation || a?.occupation || '',
    monthlyIncome: f.monthlyIncome ? String(f.monthlyIncome) : a?.monthlyIncome ? String(a.monthlyIncome) : '',
    monthlyExpenses: f.monthlyExpenses ? String(f.monthlyExpenses) : a?.monthlyExpenses ? String(a.monthlyExpenses) : '',
    houseOwnership: f.houseOwnership || '',
    yearsInResidence: f.yearsInResidence ? String(f.yearsInResidence) : '',
    address: f.address || c?.address || a?.address || '',
    addressLine2: f.addressLine2 || '',
    landmark: f.landmark || '',
    city: f.city || c?.city || a?.city || '',
    district: f.district || '',
    state: f.state || c?.state || 'Tamil Nadu',
    pincode: f.pincode || c?.pincode || '',
    branchId: f.branchId || group.branchId || c?.branchId || '',
    centerName: f.centerName || c?.centerName || a?.centerName || `${group.id} - ${group.name}`,
    groupId: formattedGroup,

    aadhaarNumber: f.aadhaarNumber || c?.aadhaarNumber || a?.aadhaarNumber || '',
    panNumber: f.panNumber || c?.panNumber || a?.panNumber || '',
    voterId: f.voterId || c?.voterId || a?.voterId || '',
    rationCard: f.rationCard || a?.rationCard || '',
    bankName: f.bankName || '',
    accountNumber: f.accountNumber || '',
    confirmAccountNumber: f.confirmAccountNumber || f.accountNumber || '',
    ifscCode: f.ifscCode || '',
    accountHolderName: f.accountHolderName || f.fullName || c?.name || '',

    nomineeName: f.nomineeName || c?.nomineeName || a?.nomineeName || '',
    nomineeRelation: f.nomineeRelation || c?.nomineeRelation || a?.nomineeRelation || '',
    nomineePhone: f.nomineePhone || c?.nomineePhone || a?.nomineePhone || '',
    nomineeAadhaar: f.nomineeAadhaar || a?.nomineeAadhaar || '',
    nomineeDob: f.nomineeDob || a?.nomineeDob || '',
    nomineeAge: f.nomineeAge ? String(f.nomineeAge) : a?.nomineeAge ? String(a.nomineeAge) : '',
    nomineePanNumber: f.nomineePanNumber || a?.nomineePanNumber || '',
    nomineeVoterId: f.nomineeVoterId || a?.nomineeVoterId || '',
    nomineeRationCard: f.nomineeRationCard || a?.nomineeRationCard || '',
    nomineeSameAddress: Boolean(f.nomineeSameAddress),
    nomineeAddress: f.nomineeAddress || '',
    guarantorName: f.guarantorName || '',
    guarantorRelation: f.guarantorRelation || '',
    guarantorPhone: f.guarantorPhone || '',
    guarantorAadhaar: f.guarantorAadhaar || '',
    guarantorIncome: f.guarantorIncome ? String(f.guarantorIncome) : '',
    groupGuaranteeConsent: Boolean(f.groupGuaranteeConsent),

    loanProduct: f.loanProduct || a?.loanProduct || '',
    requestedAmount: f.requestedAmount
      ? String(f.requestedAmount)
      : a?.loanAmount
      ? String(a.loanAmount)
      : c?.activeLoanAmount
      ? String(c.activeLoanAmount)
      : '',
    tenorWeeks: f.tenorWeeks ? String(f.tenorWeeks) : a?.tenorWeeks ? String(a.tenorWeeks) : '',
    repaymentFrequency: f.repaymentFrequency || 'Weekly',
    interestRateAnnual: f.interestRateAnnual ? String(f.interestRateAnnual) : '',
    loanPurpose: f.loanPurpose || a?.loanPurpose || '',

    physicalVisitDone: Boolean(f.physicalVisitDone),
    originalDocsVerified: Boolean(f.originalDocsVerified),
    groupConsentVerified: Boolean(f.groupConsentVerified),
    officerRemarks: f.officerRemarks || '',
  };
}
