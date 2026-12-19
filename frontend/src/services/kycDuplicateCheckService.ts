// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized KYC De-Duplication & Identity Service
// Strict anti-duplication engine: ensures 1-time unique validity per ID/phone
// across both Customers and Nominees in all registration caches & approval queues.
// ──────────────────────────────────────────────────

export interface ExistingCustomerSummary {
  customerId: string;
  customerName: string;
  phone: string;
  centerName: string;
  groupName: string;
  aadhaarNumber?: string;
  panNumber?: string;
  voterId?: string;
  rationCard?: string;
  nomineeName?: string;
  nomineePhone?: string;
  nomineeAadhaar?: string;
  nomineePanNumber?: string;
  nomineeVoterId?: string;
  nomineeRationCard?: string;
  status?: string;
  sourceStore?: string;
}

export type DuplicateMatchedField =
  | 'aadhaarNumber'
  | 'panNumber'
  | 'voterId'
  | 'rationCard'
  | 'phone'
  | 'nomineeAadhaar'
  | 'nomineePanNumber'
  | 'nomineeVoterId'
  | 'nomineeRationCard'
  | 'nomineePhone'
  // Legacy aliases kept for backwards compatibility
  | 'aadhaar'
  | 'pan';

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  matchedField?: DuplicateMatchedField;
  matchedValue?: string;
  matchedAgainstRole?: 'customer' | 'nominee' | 'self';
  existingRecord?: ExistingCustomerSummary;
  message?: string;
}

export interface DuplicateCheckParams {
  aadhaarNumber?: string;
  panNumber?: string;
  voterId?: string;
  rationCard?: string;
  phone?: string;
  nomineeAadhaar?: string;
  nomineePanNumber?: string;
  nomineeVoterId?: string;
  nomineeRationCard?: string;
  nomineePhone?: string;
  currentClientId?: string;
  recordsOverride?: ExistingCustomerSummary[];
}

type IdKind = 'aadhaar' | 'pan' | 'voterId' | 'rationCard' | 'phone';

interface FieldSpec {
  paramKey: keyof Omit<DuplicateCheckParams, 'currentClientId' | 'recordsOverride'>;
  kind: IdKind;
  actor: 'customer' | 'nominee';
  label: string;
}

const FIELD_SPECS: FieldSpec[] = [
  { paramKey: 'aadhaarNumber', kind: 'aadhaar', actor: 'customer', label: 'Aadhaar UID' },
  { paramKey: 'panNumber', kind: 'pan', actor: 'customer', label: 'PAN Card' },
  { paramKey: 'voterId', kind: 'voterId', actor: 'customer', label: 'Voter ID' },
  { paramKey: 'rationCard', kind: 'rationCard', actor: 'customer', label: 'Smart Card / Ration Card' },
  { paramKey: 'phone', kind: 'phone', actor: 'customer', label: 'Phone Number' },
  { paramKey: 'nomineeAadhaar', kind: 'aadhaar', actor: 'nominee', label: 'Nominee Aadhaar UID' },
  { paramKey: 'nomineePanNumber', kind: 'pan', actor: 'nominee', label: 'Nominee PAN Card' },
  { paramKey: 'nomineeVoterId', kind: 'voterId', actor: 'nominee', label: 'Nominee Voter ID' },
  { paramKey: 'nomineeRationCard', kind: 'rationCard', actor: 'nominee', label: 'Nominee Smart Card / Ration Card' },
  { paramKey: 'nomineePhone', kind: 'phone', actor: 'nominee', label: 'Nominee Phone Number' },
];

/**
 * Normalizes an Aadhaar number to 12 raw digits.
 */
export function normalizeAadhaar(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/\D/g, '').slice(0, 12);
}

/**
 * Normalizes a PAN number to 10 uppercase alphanumeric characters.
 */
export function normalizePan(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

/**
 * Normalizes a Voter ID / EPIC number to 10 uppercase alphanumeric characters.
 */
export function normalizeVoterId(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

/**
 * Normalizes a Smart Card / Ration Card number for comparison (strips separators).
 */
export function normalizeSmartCard(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

/**
 * Normalizes a Phone number to 10 digits.
 */
export function normalizePhone(raw?: string | null): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeByKind(kind: IdKind, raw?: string | null): string {
  switch (kind) {
    case 'aadhaar': {
      const n = normalizeAadhaar(raw);
      return n.length === 12 ? n : '';
    }
    case 'pan': {
      const n = normalizePan(raw);
      return n.length === 10 ? n : '';
    }
    case 'voterId': {
      const n = normalizeVoterId(raw);
      return n.length === 10 ? n : '';
    }
    case 'rationCard': {
      const n = normalizeSmartCard(raw);
      return n.length >= 10 && n.length <= 12 ? n : '';
    }
    case 'phone': {
      const n = normalizePhone(raw);
      return n.length === 10 ? n : '';
    }
  }
}

function readLocalJsonArray(key: string): any[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn(`Error reading ${key}:`, err);
    return [];
  }
}

/**
 * Scans all persistent local storage caches and returns all unique registered customer & nominee records.
 * Merges fields across stores so identifiers captured in any store are never dropped.
 */
export function getAllRegisteredCustomers(): ExistingCustomerSummary[] {
  const recordsMap = new Map<string, ExistingCustomerSummary>();

  const mergeRecord = (incoming: Partial<ExistingCustomerSummary> & { sourceStore: string }) => {
    const id = String(incoming.customerId || '').trim();
    const key = (
      id ||
      normalizeAadhaar(incoming.aadhaarNumber) ||
      normalizePan(incoming.panNumber) ||
      normalizeVoterId(incoming.voterId) ||
      normalizeSmartCard(incoming.rationCard) ||
      normalizePhone(incoming.phone)
    )
      .trim()
      .toUpperCase();
    if (!key) return;

    const prev = recordsMap.get(key);
    if (!prev) {
      recordsMap.set(key, {
        customerId: id || 'GLF-C-UNKNOWN',
        customerName: incoming.customerName || 'Registered Customer',
        phone: incoming.phone || '',
        centerName: incoming.centerName || 'Assigned Center',
        groupName: incoming.groupName || 'Assigned Group',
        aadhaarNumber: incoming.aadhaarNumber || '',
        panNumber: incoming.panNumber || '',
        voterId: incoming.voterId || '',
        rationCard: incoming.rationCard || '',
        nomineeName: incoming.nomineeName || '',
        nomineePhone: incoming.nomineePhone || '',
        nomineeAadhaar: incoming.nomineeAadhaar || '',
        nomineePanNumber: incoming.nomineePanNumber || '',
        nomineeVoterId: incoming.nomineeVoterId || '',
        nomineeRationCard: incoming.nomineeRationCard || '',
        status: incoming.status || 'Active',
        sourceStore: incoming.sourceStore,
      });
      return;
    }

    recordsMap.set(key, {
      ...prev,
      customerName: prev.customerName !== 'Registered Customer' ? prev.customerName : (incoming.customerName || prev.customerName),
      phone: prev.phone || incoming.phone || '',
      centerName: prev.centerName !== 'Assigned Center' ? prev.centerName : (incoming.centerName || prev.centerName),
      groupName: prev.groupName !== 'Assigned Group' ? prev.groupName : (incoming.groupName || prev.groupName),
      aadhaarNumber: prev.aadhaarNumber || incoming.aadhaarNumber || '',
      panNumber: prev.panNumber || incoming.panNumber || '',
      voterId: prev.voterId || incoming.voterId || '',
      rationCard: prev.rationCard || incoming.rationCard || '',
      nomineeName: prev.nomineeName || incoming.nomineeName || '',
      nomineePhone: prev.nomineePhone || incoming.nomineePhone || '',
      nomineeAadhaar: prev.nomineeAadhaar || incoming.nomineeAadhaar || '',
      nomineePanNumber: prev.nomineePanNumber || incoming.nomineePanNumber || '',
      nomineeVoterId: prev.nomineeVoterId || incoming.nomineeVoterId || '',
      nomineeRationCard: prev.nomineeRationCard || incoming.nomineeRationCard || '',
      status: prev.status || incoming.status || 'Active',
    });
  };

  // 1. Scan glf_monitored_customers_master
  for (const item of readLocalJsonArray('glf_monitored_customers_master')) {
    if (!item || item.isDeleted) continue;
    mergeRecord({
      customerId: item.id || item.customerId,
      customerName: item.name || item.customerName,
      phone: item.phone,
      centerName: item.centerName,
      groupName: item.groupName,
      aadhaarNumber: item.aadhaarNumber || item.kyc?.aadhaarNumber,
      panNumber: item.panNumber || item.kyc?.panNumber,
      voterId: item.voterId || item.kyc?.voterIdNumber || item.kyc?.voterId,
      rationCard: item.rationCard || item.kyc?.rationCard || item.smartCard,
      nomineeName: item.nomineeName,
      nomineePhone: item.nomineePhone,
      nomineeAadhaar: item.nomineeAadhaar,
      nomineePanNumber: item.nomineePanNumber,
      nomineeVoterId: item.nomineeVoterId,
      nomineeRationCard: item.nomineeRationCard,
      status: item.status,
      sourceStore: 'Monitored Customers',
    });
  }

  // 2. Scan glf_credit_manager_applicants_v5
  for (const item of readLocalJsonArray('glf_credit_manager_applicants_v5')) {
    if (!item || item.isDeleted) continue;
    mergeRecord({
      customerId: item.customerId || item.id,
      customerName: item.customerName,
      phone: item.phone,
      centerName: item.centerName,
      groupName: item.groupName,
      aadhaarNumber: item.aadhaarNumber,
      panNumber: item.panNumber,
      voterId: item.voterId,
      rationCard: item.rationCard,
      nomineeName: item.nomineeName,
      nomineePhone: item.nomineePhone,
      nomineeAadhaar: item.nomineeAadhaar,
      nomineePanNumber: item.nomineePanNumber,
      nomineeVoterId: item.nomineeVoterId,
      nomineeRationCard: item.nomineeRationCard,
      status: item.customerVerificationStatus || item.finalApprovalStatus,
      sourceStore: 'Credit Appraisal Queue',
    });
  }

  // 3. Scan glf_registered_customers_master
  for (const item of readLocalJsonArray('glf_registered_customers_master')) {
    if (!item || item.isDeleted) continue;
    mergeRecord({
      customerId: item.id,
      customerName: item.name,
      phone: item.phone,
      centerName: item.centerName,
      groupName: item.groupName,
      aadhaarNumber: item.kyc?.aadhaarNumber || item.aadhaarNumber,
      panNumber: item.kyc?.panNumber || item.panNumber,
      voterId: item.kyc?.voterIdNumber || item.kyc?.voterId || item.voterId,
      rationCard: item.kyc?.rationCard || item.rationCard,
      nomineeName: item.nominee?.name || item.nomineeName,
      nomineePhone: item.nominee?.phone || item.nomineePhone,
      nomineeAadhaar: item.nominee?.aadhaarNumber || item.nomineeAadhaar,
      nomineePanNumber: item.nominee?.panNumber || item.nomineePanNumber,
      nomineeVoterId: item.nominee?.voterId || item.nomineeVoterId,
      nomineeRationCard: item.nominee?.rationCard || item.nomineeRationCard,
      status: item.status,
      sourceStore: 'Registered Customers',
    });
  }

  // 4. Scan glf_clients_cache (full formData + kycData)
  for (const item of readLocalJsonArray('glf_clients_cache')) {
    if (!item || item.isDeleted) continue;
    const f = item.formData || {};
    const k = item.kycData || {};
    mergeRecord({
      customerId: item.id || f.clientId,
      customerName: f.fullName || f.clientName || f.name,
      phone: f.phone || f.mobile || k.mobile,
      centerName: f.centerName,
      groupName: f.groupId || f.groupName,
      aadhaarNumber: f.aadhaarNumber || k.aadhaarNumber,
      panNumber: f.panNumber || f.pan || k.panNumber || k.pan,
      voterId: f.voterId || k.voterId,
      rationCard: f.rationCard || k.rationCard || k.smartCard,
      nomineeName: f.nomineeName,
      nomineePhone: f.nomineePhone,
      nomineeAadhaar: f.nomineeAadhaar,
      nomineePanNumber: f.nomineePanNumber,
      nomineeVoterId: f.nomineeVoterId,
      nomineeRationCard: f.nomineeRationCard,
      status: item.status || f.clientStatus,
      sourceStore: 'Clients Cache',
    });
  }

  return Array.from(recordsMap.values());
}

function getRecordValuesByKind(rec: ExistingCustomerSummary, kind: IdKind): {
  customerVal: string;
  nomineeVal: string;
} {
  switch (kind) {
    case 'aadhaar':
      return {
        customerVal: normalizeByKind('aadhaar', rec.aadhaarNumber),
        nomineeVal: normalizeByKind('aadhaar', rec.nomineeAadhaar),
      };
    case 'pan':
      return {
        customerVal: normalizeByKind('pan', rec.panNumber),
        nomineeVal: normalizeByKind('pan', rec.nomineePanNumber),
      };
    case 'voterId':
      return {
        customerVal: normalizeByKind('voterId', rec.voterId),
        nomineeVal: normalizeByKind('voterId', rec.nomineeVoterId),
      };
    case 'rationCard':
      return {
        customerVal: normalizeByKind('rationCard', rec.rationCard),
        nomineeVal: normalizeByKind('rationCard', rec.nomineeRationCard),
      };
    case 'phone':
      return {
        customerVal: normalizeByKind('phone', rec.phone),
        nomineeVal: normalizeByKind('phone', rec.nomineePhone),
      };
  }
}

/**
 * Checks all Customer and Nominee KYC/Phone identifiers against:
 * 1) Each other inside the current form (Customer cannot reuse own ID/phone as Nominee)
 * 2) All previously registered Customers' and Nominees' IDs/phones across the system.
 * Returns every matching conflict so the UI can highlight all duplicate fields at once.
 */
export function checkAllKycDuplicates(params: DuplicateCheckParams): DuplicateCheckResult[] {
  const results: DuplicateCheckResult[] = [];
  const excludeClientId = (params.currentClientId || '').trim().toUpperCase();
  const allCustomers = params.recordsOverride ?? getAllRegisteredCustomers();

  const normalizedInputs = new Map<FieldSpec['paramKey'], string>();
  for (const spec of FIELD_SPECS) {
    const normVal = normalizeByKind(spec.kind, params[spec.paramKey]);
    if (normVal) {
      normalizedInputs.set(spec.paramKey, normVal);
    }
  }

  if (normalizedInputs.size === 0) {
    return results;
  }

  // 1. Check Customer vs Nominee self-duplication within the same registration
  const pairs: Array<{ custSpec: FieldSpec; nomSpec: FieldSpec }> = [
    { custSpec: FIELD_SPECS[0], nomSpec: FIELD_SPECS[5] },
    { custSpec: FIELD_SPECS[1], nomSpec: FIELD_SPECS[6] },
    { custSpec: FIELD_SPECS[2], nomSpec: FIELD_SPECS[7] },
    { custSpec: FIELD_SPECS[3], nomSpec: FIELD_SPECS[8] },
    { custSpec: FIELD_SPECS[4], nomSpec: FIELD_SPECS[9] },
  ];

  const flaggedKeys = new Set<string>();

  for (const { custSpec, nomSpec } of pairs) {
    const custVal = normalizedInputs.get(custSpec.paramKey);
    const nomVal = normalizedInputs.get(nomSpec.paramKey);
    if (custVal && nomVal && custVal === nomVal) {
      flaggedKeys.add(nomSpec.paramKey);
      results.push({
        isDuplicate: true,
        matchedField: nomSpec.paramKey,
        matchedValue: nomVal,
        matchedAgainstRole: 'self',
        message: `Already exists data! ${nomSpec.label} cannot be the same as the customer's ${custSpec.label}.`,
      });
    }
  }

  // 2. Check every entered Customer & Nominee ID/Phone against every existing Customer & Nominee
  for (const spec of FIELD_SPECS) {
    if (flaggedKeys.has(spec.paramKey)) continue;
    const val = normalizedInputs.get(spec.paramKey);
    if (!val) continue;

    for (const cust of allCustomers) {
      const custId = (cust.customerId || '').trim().toUpperCase();
      if (excludeClientId && custId === excludeClientId) {
        continue;
      }

      const { customerVal, nomineeVal } = getRecordValuesByKind(cust, spec.kind);

      if (customerVal && customerVal === val) {
        flaggedKeys.add(spec.paramKey);
        results.push({
          isDuplicate: true,
          matchedField: spec.paramKey,
          matchedValue: val,
          matchedAgainstRole: 'customer',
          existingRecord: cust,
          message: `Already exists data! ${spec.label} is already registered to customer ${cust.customerName} (${cust.customerId}). Duplicate registration is not allowed.`,
        });
        break;
      }

      if (nomineeVal && nomineeVal === val) {
        flaggedKeys.add(spec.paramKey);
        const nomLabel = cust.nomineeName ? `${cust.nomineeName} (Nominee of ${cust.customerName} - ${cust.customerId})` : `Nominee of ${cust.customerName} (${cust.customerId})`;
        results.push({
          isDuplicate: true,
          matchedField: spec.paramKey,
          matchedValue: val,
          matchedAgainstRole: 'nominee',
          existingRecord: cust,
          message: `Already exists data! ${spec.label} is already registered for ${nomLabel}. One-time ID/Phone validity allows only one registration.`,
        });
        break;
      }
    }
  }

  return results;
}

/**
 * Checks whether any provided Customer or Nominee identifier/phone is already registered.
 * Returns the highest-priority conflict or `{ isDuplicate: false }`.
 */
export function checkKycDuplicates(params: DuplicateCheckParams): DuplicateCheckResult {
  const all = checkAllKycDuplicates(params);
  return all.length > 0 ? all[0] : { isDuplicate: false };
}
