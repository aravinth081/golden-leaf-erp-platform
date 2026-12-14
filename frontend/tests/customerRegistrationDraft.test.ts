declare const process: any;

import {
  hasMeaningfulDraftContent,
  saveCustomerRegistrationDraft,
  loadCustomerRegistrationDraft,
  clearCustomerRegistrationDraft,
  saveBackupCustomerDraft,
  loadBackupCustomerDraft,
  clearBackupCustomerDraft,
  type CustomerRegistrationDraft,
} from '../src/utils/customerRegistrationDraft';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

const sampleDraft = (overrides?: Partial<CustomerRegistrationDraft>): CustomerRegistrationDraft => ({
  savedAt: '2026-12-14T14:20:00.000Z',
  branchId: 'BR-01',
  currentStep: 2,
  maxCompletedStep: 1,
  isCustomTenor: false,
  selectedGroupId: 'GRP-001',
  editingMemberClientId: null,
  formData: {
    clientId: 'GLF-C-88499',
    fullName: 'Meera Devi',
    guardianName: 'Ramanathan K',
    phone: '9840123456',
    city: 'Rishivandiyam',
    pincode: '606205',
    aadhaarNumber: '123456789012',
    groupId: 'GRP-001 (Shanthi Group)',
  },
  docs: {
    photoPreview: 'https://res.cloudinary.com/demo/image/upload/photo.jpg',
    aadhaarDocName: 'aadhaar.jpg',
    aadhaarPreview: 'https://res.cloudinary.com/demo/image/upload/aadhaar.jpg',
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
  },
  ...overrides,
});

console.log('\n======================================================');
console.log(' CUSTOMER REGISTRATION DRAFT PERSISTENCE TESTS');
console.log('======================================================\n');

// 1. Meaningful content detection
assert(
  !hasMeaningfulDraftContent({ clientId: 'GLF-C-12345', groupId: 'GRP-001', requestedAmount: '25000' }, {}),
  'Untouched form with only auto-generated clientId & group loan amount is not treated as dirty draft'
);
assert(
  hasMeaningfulDraftContent({ fullName: 'Lakshmi' }, {}),
  'Typing fullName marks draft as meaningful'
);
assert(
  hasMeaningfulDraftContent({}, { photoPreview: 'https://res.cloudinary.com/demo/img.png' }),
  'Uploading a document preview marks draft as meaningful'
);

// 2. Save, Load & Clear scoped by userId
clearCustomerRegistrationDraft('cro-1');
clearCustomerRegistrationDraft('cro-2');
const d1 = sampleDraft();
assert(saveCustomerRegistrationDraft('cro-1', d1), 'Saves active draft for cro-1');
const loaded1 = loadCustomerRegistrationDraft('cro-1');
assert(
  loaded1?.formData.fullName === 'Meera Devi' &&
    loaded1?.formData.pincode === '606205' &&
    loaded1?.currentStep === 2 &&
    loaded1?.docs.aadhaarDocName === 'aadhaar.jpg',
  'Restores formData, step progress, and document metadata after route switch'
);
assert(loadCustomerRegistrationDraft('cro-2') === null, 'Drafts are isolated per userId');

// 3. Backup draft preserves entries if user resets form
clearBackupCustomerDraft('cro-1');
assert(saveBackupCustomerDraft('cro-1', d1), 'Saves backup draft snapshot on reset');
const backup1 = loadBackupCustomerDraft('cro-1');
assert(backup1?.formData.fullName === 'Meera Devi', 'Backup draft restores details on demand');

// 4. Quota fallback strips large base64 strings while preserving text & Cloudinary URLs
const origSetItem = globalThis.localStorage.setItem;
let throwOnce = true;
globalThis.localStorage.setItem = ((k: string, v: string) => {
  if (throwOnce && v.length > 50_000) {
    throwOnce = false;
    throw new Error('QuotaExceededError');
  }
  return origSetItem.call(globalThis.localStorage, k, v);
}) as any;

const hugeBase64 = 'data:image/png;base64,' + 'A'.repeat(120_000);
const dLarge = sampleDraft({
  docs: {
    ...sampleDraft().docs,
    panPreview: hugeBase64,
  },
});
const savedCompact = saveCustomerRegistrationDraft('cro-1', dLarge);
globalThis.localStorage.setItem = origSetItem;

const loadedCompact = loadCustomerRegistrationDraft('cro-1');
assert(
  savedCompact &&
    loadedCompact?.formData.fullName === 'Meera Devi' &&
    loadedCompact?.docs.photoPreview === 'https://res.cloudinary.com/demo/image/upload/photo.jpg' &&
    loadedCompact?.docs.panPreview === null,
  'Quota fallback strips huge base64 blob while preserving all form text and Cloudinary URLs'
);

clearCustomerRegistrationDraft('cro-1');
clearBackupCustomerDraft('cro-1');

console.log('\n------------------------------------------------------');
console.log(` RESULTS: ${passed} passed, ${failed} failed`);
console.log('------------------------------------------------------\n');

if (failed > 0) process.exit(1);
