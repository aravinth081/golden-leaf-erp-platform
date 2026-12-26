// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Customer Cross-Verification Types
// Read-only customer inspection + independent verification & audit logs
// ──────────────────────────────────────────────────

export type CrossVerificationLoanType = 'GROUP_LOAN' | 'GOLD_LOAN' | 'BUSINESS_LOAN';

export type CrossVerificationStatus =
  | 'Pending Verification'
  | 'Partially Verified'
  | 'Cross-Verified'
  | 'Correction Required';

export type ChecklistItemDecision =
  | 'PENDING'
  | 'VERIFIED'
  | 'MISMATCH'
  | 'CORRECTION_REQUIRED';

export type CrossVerificationActionType =
  | 'MARK_VERIFIED'
  | 'MARK_MISMATCH'
  | 'REQUEST_CORRECTION'
  | 'ADD_REMARKS'
  | 'PHOTO_VERIFIED'
  | 'DOCUMENT_VERIFIED'
  | 'SUBMIT_CROSS_VERIFICATION';

export interface CrossVerificationChecklist {
  customerNameVerified: ChecklistItemDecision;
  customerPhoneVerified: ChecklistItemDecision;
  nomineeNameVerified: ChecklistItemDecision;
  nomineePhoneVerified: ChecklistItemDecision;
  residentialAddressVerified: ChecklistItemDecision;
  // Business Loan specific checklist items
  shopPhotoVerified?: ChecklistItemDecision;
  homePhotoVerified?: ChecklistItemDecision;
  uploadedDocumentsVerified?: ChecklistItemDecision;
  individualDocumentStatuses?: Record<string, ChecklistItemDecision>;
}

export interface CrossVerificationAuditEntry {
  id: string;
  recordKey: string;
  loanType: CrossVerificationLoanType;
  recordId: string;
  customerName: string;
  branchId: string;
  verifiedBy: string;
  hrEmployeeId: string;
  verificationDate: string;
  verificationTime: string;
  timestampIso: string;
  previousStatus: CrossVerificationStatus;
  currentStatus: CrossVerificationStatus;
  action: CrossVerificationActionType;
  remarks: string;
}

export interface HRCrossVerificationRecord {
  recordKey: string;
  loanType: CrossVerificationLoanType;
  recordId: string;
  groupId?: string;
  groupName?: string;
  branchId: string;
  branchName: string;
  customerId?: string;
  customerName: string;
  status: CrossVerificationStatus;
  checklist: CrossVerificationChecklist;
  remarks: string;
  correctionReason?: string;
  verifiedBy?: string;
  hrEmployeeId?: string;
  verificationDate?: string;
  verificationTime?: string;
  updatedAt: string;
  history: CrossVerificationAuditEntry[];
}

export interface HRUploadedDocumentItem {
  id: string;
  name: string;
  type: 'IMAGE' | 'PDF' | 'MISSING';
  category: 'SHOP_PHOTO' | 'HOME_PHOTO' | 'DOCUMENT';
  fileUrl?: string;
  fileName?: string;
  originalStatus?: string;
  description?: string;
  hrDecision: ChecklistItemDecision;
}

export interface HRGroupMemberSummary {
  recordKey: string;
  groupId: string;
  groupName: string;
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  nomineeName: string;
  nomineePhone: string;
  nomineeRelation?: string;
  residentialAddress: string;
  verificationStatus: CrossVerificationStatus;
  verificationRecord: HRCrossVerificationRecord;
}

export interface HRCollectionGroupSummary {
  id: string;
  name: string;
  branchId: string;
  branchName: string;
  totalMembers: number;
  verificationStatus: CrossVerificationStatus;
  verifiedCount: number;
  correctionCount: number;
  members: HRGroupMemberSummary[];
}

export interface HRGoldCustomerSummary {
  recordKey: string;
  loanId: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  nomineeName: string;
  nomineePhone: string;
  nomineeRelation?: string;
  residentialAddress: string;
  verificationStatus: CrossVerificationStatus;
  verificationRecord: HRCrossVerificationRecord;
}

export interface HRBusinessCustomerSummary {
  recordKey: string;
  loanId: string;
  branchId: string;
  branchName: string;
  businessName?: string;
  customerName: string;
  customerPhone: string;
  nomineeName: string;
  nomineePhone: string;
  nomineeRelation?: string;
  residentialAddress: string;
  shopAddress?: string;
  shopPhotoUrl?: string;
  homePhotoUrl?: string;
  documents: HRUploadedDocumentItem[];
  verificationStatus: CrossVerificationStatus;
  verificationRecord: HRCrossVerificationRecord;
}
