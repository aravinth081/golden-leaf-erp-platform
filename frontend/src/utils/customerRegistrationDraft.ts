// ──────────────────────────────────────────────────
// Golden Leaf Finance — Customer Registration Draft Persistence
// Ensures partially entered customer onboarding fields, step progress,
// and uploaded documents survive accidental navigation to other sections.
// ──────────────────────────────────────────────────

export interface CustomerRegistrationDraftDocs {
  photoPreview: string | null;
  aadhaarDocName: string | null;
  aadhaarPreview: string | null;
  aadhaarBackDocName?: string | null;
  aadhaarBackPreview?: string | null;
  panDocName: string | null;
  panPreview: string | null;
  voterDocName: string | null;
  voterPreview: string | null;
  smartCardDocName: string | null;
  smartCardPreview: string | null;
  passbookDocName: string | null;
  passbookPreview: string | null;
  otherDocName: string | null;
  otherDocTitle: string;
  otherPreview: string | null;
  nomineePhotoPreview?: string | null;
  nomineeAadhaarDocName?: string | null;
  nomineeAadhaarPreview?: string | null;
  nomineeAadhaarBackDocName?: string | null;
  nomineeAadhaarBackPreview?: string | null;
  nomineePanDocName?: string | null;
  nomineePanPreview?: string | null;
  nomineeVoterDocName?: string | null;
  nomineeVoterPreview?: string | null;
}

export interface CustomerRegistrationDraft {
  savedAt: string;
  branchId: string;
  currentStep: number;
  maxCompletedStep: number;
  isCustomTenor: boolean;
  selectedGroupId: string;
  editingMemberClientId: string | null;
  formData: Record<string, any>;
  docs: CustomerRegistrationDraftDocs;
}

const DRAFT_KEY_PREFIX = 'glf_customer_reg_draft_v1';
const BACKUP_DRAFT_KEY_PREFIX = 'glf_customer_reg_backup_v1';

const MEANINGFUL_TEXT_FIELDS = [
  'fullName',
  'guardianName',
  'phone',
  'alternatePhone',
  'email',
  'dob',
  'age',
  'gender',
  'maritalStatus',
  'occupation',
  'monthlyIncome',
  'monthlyExpenses',
  'houseOwnership',
  'yearsInResidence',
  'address',
  'landmark',
  'city',
  'district',
  'pincode',
  'aadhaarNumber',
  'panNumber',
  'voterId',
  'rationCard',
  'bankName',
  'accountNumber',
  'confirmAccountNumber',
  'ifscCode',
  'accountHolderName',
  'nomineeName',
  'nomineeRelation',
  'nomineePhone',
  'nomineeAadhaar',
  'nomineeDob',
  'nomineeAge',
  'nomineePanNumber',
  'nomineeVoterId',
  'nomineeRationCard',
  'nomineeAddress',
  'guarantorName',
  'guarantorRelation',
  'guarantorPhone',
  'guarantorAadhaar',
  'guarantorIncome',
  'loanProduct',
  'loanPurpose',
  'officerRemarks',
] as const;

export const getDraftStorageKey = (userId?: string | null): string =>
  `${DRAFT_KEY_PREFIX}:${(userId || 'default').trim() || 'default'}`;

export const getBackupDraftStorageKey = (userId?: string | null): string =>
  `${BACKUP_DRAFT_KEY_PREFIX}:${(userId || 'default').trim() || 'default'}`;

/** Returns true when the user has typed customer inputs or attached KYC documents. */
export const hasMeaningfulDraftContent = (
  formData: Record<string, any> | null | undefined,
  docs?: Partial<CustomerRegistrationDraftDocs> | null
): boolean => {
  if (!formData && !docs) return false;
  if (formData) {
    for (const key of MEANINGFUL_TEXT_FIELDS) {
      if (String(formData[key] ?? '').trim().length > 0) {
        return true;
      }
    }
    if (
      Boolean(formData.nomineeSameAddress) ||
      Boolean(formData.groupGuaranteeConsent) ||
      Boolean(formData.physicalVisitDone) ||
      Boolean(formData.originalDocsVerified) ||
      Boolean(formData.groupConsentVerified)
    ) {
      return true;
    }
  }
  if (docs) {
    if (
      docs.photoPreview ||
      docs.aadhaarPreview ||
      docs.aadhaarBackPreview ||
      docs.panPreview ||
      docs.voterPreview ||
      docs.smartCardPreview ||
      docs.passbookPreview ||
      docs.otherPreview ||
      docs.aadhaarDocName ||
      docs.aadhaarBackDocName ||
      docs.panDocName ||
      docs.voterDocName ||
      docs.smartCardDocName ||
      docs.passbookDocName ||
      docs.otherDocName ||
      docs.nomineePhotoPreview ||
      docs.nomineeAadhaarPreview ||
      docs.nomineeAadhaarBackPreview ||
      docs.nomineePanPreview ||
      docs.nomineeVoterPreview ||
      docs.nomineeAadhaarDocName ||
      docs.nomineeAadhaarBackDocName ||
      docs.nomineePanDocName ||
      docs.nomineeVoterDocName
    ) {
      return true;
    }
  }
  return false;
};

const stripOversizedDataUrls = (draft: CustomerRegistrationDraft): CustomerRegistrationDraft => {
  const sanitize = (val: string | null | undefined): string | null => {
    if (!val) return null;
    if (val.startsWith('data:') && val.length > 100_000) return null;
    return val;
  };
  return {
    ...draft,
    docs: {
      ...draft.docs,
      photoPreview: sanitize(draft.docs.photoPreview),
      aadhaarPreview: sanitize(draft.docs.aadhaarPreview),
      aadhaarBackPreview: sanitize(draft.docs.aadhaarBackPreview),
      panPreview: sanitize(draft.docs.panPreview),
      voterPreview: sanitize(draft.docs.voterPreview),
      smartCardPreview: sanitize(draft.docs.smartCardPreview),
      passbookPreview: sanitize(draft.docs.passbookPreview),
      otherPreview: sanitize(draft.docs.otherPreview),
      nomineePhotoPreview: sanitize(draft.docs.nomineePhotoPreview),
      nomineeAadhaarPreview: sanitize(draft.docs.nomineeAadhaarPreview),
      nomineeAadhaarBackPreview: sanitize(draft.docs.nomineeAadhaarBackPreview),
      nomineePanPreview: sanitize(draft.docs.nomineePanPreview),
      nomineeVoterPreview: sanitize(draft.docs.nomineeVoterPreview),
    },
  };
};

const writeDraftKey = (key: string, draft: CustomerRegistrationDraft): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    try {
      const compact = stripOversizedDataUrls(draft);
      localStorage.setItem(key, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
};

const readDraftKey = (key: string): CustomerRegistrationDraft | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomerRegistrationDraft;
    if (!parsed || typeof parsed !== 'object' || !parsed.formData) return null;
    return parsed;
  } catch {
    return null;
  }
};

export const saveCustomerRegistrationDraft = (
  userId: string | null | undefined,
  draft: CustomerRegistrationDraft
): boolean => writeDraftKey(getDraftStorageKey(userId), draft);

export const loadCustomerRegistrationDraft = (
  userId?: string | null
): CustomerRegistrationDraft | null => readDraftKey(getDraftStorageKey(userId));

export const clearCustomerRegistrationDraft = (userId?: string | null): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getDraftStorageKey(userId));
  } catch {
    // ignore
  }
};

export const saveBackupCustomerDraft = (
  userId: string | null | undefined,
  draft: CustomerRegistrationDraft
): boolean => writeDraftKey(getBackupDraftStorageKey(userId), draft);

export const loadBackupCustomerDraft = (
  userId?: string | null
): CustomerRegistrationDraft | null => readDraftKey(getBackupDraftStorageKey(userId));

export const clearBackupCustomerDraft = (userId?: string | null): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getBackupDraftStorageKey(userId));
  } catch {
    // ignore
  }
};
