declare const process: any;

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  hasMeaningfulDraftContent,
  saveCustomerRegistrationDraft,
  loadCustomerRegistrationDraft,
  clearCustomerRegistrationDraft,
  type CustomerRegistrationDraft,
} from '../src/utils/customerRegistrationDraft';

let passed = 0;
let failed = 0;

// Provide an in-memory localStorage mock when running under Node.js
if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      if (String(val).length > 50_000) {
        throw new Error('QuotaExceededError');
      }
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

function assert(condition: boolean, label: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

console.log('\n======================================================');
console.log(' AADHAAR BACK PHOTO RESET & ISOLATION TESTS');
console.log('======================================================\n');

// 1. Draft helper support for Aadhaar back photos
assert(
  hasMeaningfulDraftContent({}, { aadhaarBackPreview: 'https://res.cloudinary.com/demo/back.jpg' }),
  'Uploading customer Aadhaar back preview marks draft as meaningful',
);
assert(
  hasMeaningfulDraftContent({}, { nomineeAadhaarBackPreview: 'https://res.cloudinary.com/demo/nom-back.jpg' }),
  'Uploading nominee Aadhaar back preview marks draft as meaningful',
);

const oversizedDataUrl = `data:image/jpeg;base64,${'A'.repeat(110_000)}`;
const draftWithBack: CustomerRegistrationDraft = {
  savedAt: '2026-12-23T10:00:00.000Z',
  branchId: 'BR-01',
  currentStep: 2,
  maxCompletedStep: 1,
  isCustomTenor: false,
  selectedGroupId: 'GRP-001',
  editingMemberClientId: null,
  formData: { clientId: 'GLF-C-10001', fullName: 'Kaveri' },
  docs: {
    photoPreview: null,
    aadhaarDocName: 'front.jpg',
    aadhaarPreview: 'https://res.cloudinary.com/demo/front.jpg',
    aadhaarBackDocName: 'back.jpg',
    aadhaarBackPreview: 'https://res.cloudinary.com/demo/back.jpg',
    panDocName: null,
    panPreview: null,
    voterDocName: null,
    voterPreview: null,
    smartCardDocName: null,
    smartCardPreview: null,
    passbookDocName: null,
    passbookPreview: null,
    otherDocName: null,
    otherDocTitle: '',
    otherPreview: null,
    nomineeAadhaarBackDocName: 'nom-back.jpg',
    nomineeAadhaarBackPreview: oversizedDataUrl,
  },
};

clearCustomerRegistrationDraft('cro-back-test');
assert(saveCustomerRegistrationDraft('cro-back-test', draftWithBack), 'Saves draft containing Aadhaar back photo metadata');
const restored = loadCustomerRegistrationDraft('cro-back-test');
assert(
  restored?.docs.aadhaarBackDocName === 'back.jpg' &&
    restored?.docs.aadhaarBackPreview === 'https://res.cloudinary.com/demo/back.jpg' &&
    restored?.docs.nomineeAadhaarBackDocName === 'nom-back.jpg' &&
    restored?.docs.nomineeAadhaarBackPreview === null,
  'Preserves cloud Aadhaar back URLs while stripping oversized nominee Aadhaar back base64 data URLs',
);
clearCustomerRegistrationDraft('cro-back-test');

// 2. Source checks on CustomerRegistrationPage.tsx
const regPagePath = path.resolve(__dirname, '../src/modules/customer/CustomerRegistrationPage.tsx');
const regSource = fs.readFileSync(regPagePath, 'utf-8');

const extractBlock = (src: string, startMarker: string, endMarker: string): string => {
  const startIdx = src.indexOf(startMarker);
  if (startIdx < 0) return '';
  const endIdx = src.indexOf(endMarker, startIdx);
  return endIdx < 0 ? src.slice(startIdx) : src.slice(startIdx, endIdx);
};

const clearHelperBlock = extractBlock(regSource, 'const clearAllDocumentUploads = () => {', 'const handleReset = () => {');
assert(
  clearHelperBlock.includes('setAadhaarPreview(null);') &&
    clearHelperBlock.includes('setAadhaarDocName(null);') &&
    clearHelperBlock.includes('setAadhaarBackPreview(null);') &&
    clearHelperBlock.includes('setAadhaarBackDocName(null);') &&
    clearHelperBlock.includes('setNomineeAadhaarPreview(null);') &&
    clearHelperBlock.includes('setNomineeAadhaarDocName(null);') &&
    clearHelperBlock.includes('setNomineeAadhaarBackPreview(null);') &&
    clearHelperBlock.includes('setNomineeAadhaarBackDocName(null);'),
  'clearAllDocumentUploads resets both customer and nominee Aadhaar front & back previews and filenames',
);

const handleResetBlock = extractBlock(regSource, 'const handleReset = () => {', 'const resetForNextCustomer =');
assert(
  handleResetBlock.includes('clearAllDocumentUploads();'),
  'handleReset clears all document uploads including Aadhaar back photo',
);

const resetNextBlock = extractBlock(regSource, 'const resetForNextCustomer =', 'const handleStartNewMemberInGroup');
assert(
  resetNextBlock.includes('clearAllDocumentUploads();'),
  'resetForNextCustomer clears all document uploads before registering the next customer',
);

const modifyMemberBlock = extractBlock(regSource, 'const handleModifyGroupMember =', 'const handleSubmit =');
assert(
  modifyMemberBlock.includes('setAadhaarBackDocName(null);') &&
    modifyMemberBlock.includes('setAadhaarBackPreview(') &&
    modifyMemberBlock.includes('member.kycData?.aadhaarBackUrl') &&
    modifyMemberBlock.includes('member.monitoredCustomer?.aadhaarBackUrl') &&
    modifyMemberBlock.includes('setNomineeAadhaarBackDocName(null);') &&
    modifyMemberBlock.includes('setNomineeAadhaarBackPreview('),
  'handleModifyGroupMember hydrates target member Aadhaar back previews (or null) and clears stale doc names',
);

const submitBlock = extractBlock(regSource, 'const handleSubmit = async', 'const kycStepValid');
assert(
  submitBlock.includes('aadhaarBackUrl: cloudAadhaarBackUrl') &&
    submitBlock.includes('clearAllDocumentUploads();'),
  'handleSubmit persists aadhaarBackUrl into kycData and clears document uploads after submit succeeds',
);

const docUploadBlock = extractBlock(regSource, "if (type === 'aadhaar_back')", "if (type === 'aadhaar')");
assert(
  (docUploadBlock.match(/e\.target\.value = '';/g) || []).length >= 2,
  'handleDocUpload resets file input value in finally for aadhaar_back and nominee_aadhaar_back',
);

const draftSnapshotBlock = extractBlock(regSource, 'const buildDraftSnapshot =', 'const applyDraftSnapshot =');
assert(
  draftSnapshotBlock.includes('aadhaarBackDocName,') &&
    draftSnapshotBlock.includes('aadhaarBackPreview,') &&
    draftSnapshotBlock.includes('nomineeAadhaarBackDocName,') &&
    draftSnapshotBlock.includes('nomineeAadhaarBackPreview,'),
  'buildDraftSnapshot serializes Aadhaar back doc names and previews',
);

const applySnapshotBlock = extractBlock(regSource, 'const applyDraftSnapshot =', 'const restoreSavedDraft =');
assert(
  applySnapshotBlock.includes('setAadhaarBackDocName(docs.aadhaarBackDocName ?? null);') &&
    applySnapshotBlock.includes('setAadhaarBackPreview(docs.aadhaarBackPreview ?? null);') &&
    applySnapshotBlock.includes('setNomineeAadhaarBackDocName(docs.nomineeAadhaarBackDocName ?? null);') &&
    applySnapshotBlock.includes('setNomineeAadhaarBackPreview(docs.nomineeAadhaarBackPreview ?? null);'),
  'applyDraftSnapshot restores or clears Aadhaar back states cleanly',
);

// 3. Persistence in clientService.ts and monitoringDataService.ts
const clientServiceSource = fs.readFileSync(
  path.resolve(__dirname, '../src/services/clientService.ts'),
  'utf-8',
);
assert(
  clientServiceSource.includes("nomineeAadhaarBackUrl: kycData?.nomineeAadhaarBackUrl || '',"),
  'clientService saves nomineeAadhaarBackUrl into monitored customers master',
);

const monitoringServiceSource = fs.readFileSync(
  path.resolve(__dirname, '../src/services/monitoringDataService.ts'),
  'utf-8',
);
assert(
  monitoringServiceSource.includes('aadhaarBackUrl: pickStr(prev?.aadhaarBackUrl, kyc.aadhaarBackUrl)') &&
    monitoringServiceSource.includes('aadhaarBackUrl: pickStr(prev?.aadhaarBackUrl, app.aadhaarBackUrl)'),
  'monitoringDataService preserves aadhaarBackUrl during cloud sync',
);

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
