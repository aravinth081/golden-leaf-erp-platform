declare const process: any;

import fs from 'node:fs';
import path from 'node:path';
import {
  checkAllKycDuplicates,
  checkKycDuplicates,
  getAllRegisteredCustomers,
  normalizeAadhaar,
  normalizePan,
  normalizePhone,
  normalizeSmartCard,
  normalizeVoterId,
} from '../src/services/kycDuplicateCheckService.ts';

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

// Lightweight localStorage mock for Node test execution
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k),
  clear: () => store.clear(),
};

console.log('\n======================================================');
console.log(' KYC & NOMINEE 1-TIME VALIDITY DUPLICATE CHECK TESTS');
console.log('======================================================\n');

// Seed localStorage across multiple stores to verify merging & cross-role checks
localStorage.setItem(
  'glf_monitored_customers_master',
  JSON.stringify([
    {
      id: 'GLF-C-10001',
      name: 'Kavitha Murugan',
      phone: '9876543210',
      centerName: 'C-01',
      groupName: 'G-01',
      aadhaarNumber: '111122223333',
      panNumber: 'ABCDE1234F',
      voterId: 'ZVA0547372',
      nomineeName: 'Murugan S',
      nomineePhone: '9840111222',
      status: 'Active',
    },
  ])
);

localStorage.setItem(
  'glf_clients_cache',
  JSON.stringify([
    {
      id: 'GLF-C-10001',
      isDeleted: false,
      formData: {
        clientId: 'GLF-C-10001',
        fullName: 'Kavitha Murugan',
        rationCard: '333761284758',
        nomineeAadhaar: '444455556666',
        nomineePanNumber: 'FGHIJ5678K',
        nomineeVoterId: 'TNX9876543',
        nomineeRationCard: '02/G/0123456',
      },
      kycData: {},
    },
  ])
);

const merged = getAllRegisteredCustomers();
assert(merged.length === 1, 'Merges duplicate customer records across monitored & clients caches');
assert(merged[0].rationCard === '333761284758', 'Preserves customer Smart Card from clients cache');
assert(merged[0].nomineeVoterId === 'TNX9876543', 'Preserves nominee Voter ID from clients cache');
assert(merged[0].nomineeRationCard === '02/G/0123456', 'Preserves nominee Smart Card from clients cache');

// 1. Customer duplicates across all 5 identifiers
assert(
  checkKycDuplicates({ aadhaarNumber: '111122223333', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate customer Aadhaar UID'
);
assert(
  checkKycDuplicates({ panNumber: 'abcde1234f', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate customer PAN Card (case-insensitive)'
);
assert(
  checkKycDuplicates({ voterId: 'zva0547372', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate customer Voter ID'
);
assert(
  checkKycDuplicates({ rationCard: '333761284758', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate customer Smart Card / Ration Card'
);
assert(
  checkKycDuplicates({ phone: '+91 9876543210', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate customer Phone Number'
);

// 2. Nominee duplicates across all 5 identifiers against previous nominee
assert(
  checkKycDuplicates({ nomineeAadhaar: '444455556666', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate nominee Aadhaar UID used by previous nominee'
);
assert(
  checkKycDuplicates({ nomineePanNumber: 'FGHIJ5678K', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate nominee PAN Card used by previous nominee'
);
assert(
  checkKycDuplicates({ nomineeVoterId: 'TNX9876543', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate nominee Voter ID used by previous nominee'
);
assert(
  checkKycDuplicates({ nomineeRationCard: '02G0123456', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate nominee Smart Card (with/without slashes)'
);
assert(
  checkKycDuplicates({ nomineePhone: '9840111222', currentClientId: 'GLF-C-99999' }).isDuplicate,
  'Blocks duplicate nominee Phone Number used by previous nominee'
);

// 3. Cross-role: Previous Nominee ID cannot register as Customer & Previous Customer ID cannot register as Nominee
const nomAsCust = checkKycDuplicates({ voterId: 'TNX9876543', currentClientId: 'GLF-C-99999' });
assert(
  nomAsCust.isDuplicate && nomAsCust.matchedAgainstRole === 'nominee' && (nomAsCust.message || '').includes('Already exists data'),
  'Blocks previous Nominee Voter ID from registering as new Customer with "Already exists data" message'
);

const custAsNom = checkKycDuplicates({ nomineeAadhaar: '111122223333', currentClientId: 'GLF-C-99999' });
assert(
  custAsNom.isDuplicate && custAsNom.matchedAgainstRole === 'customer' && (custAsNom.message || '').includes('Already exists data'),
  'Blocks previous Customer Aadhaar from registering as new Nominee'
);

const custPhoneAsNom = checkKycDuplicates({ nomineePhone: '9876543210', currentClientId: 'GLF-C-99999' });
assert(
  custPhoneAsNom.isDuplicate && custPhoneAsNom.matchedAgainstRole === 'customer',
  'Blocks previous Customer Phone from registering as new Nominee'
);

// 4. Intra-form self-duplication (same form customer & nominee cannot share an ID/phone)
const selfDup = checkAllKycDuplicates({
  aadhaarNumber: '777788889999',
  nomineeAadhaar: '777788889999',
  phone: '9000011111',
  nomineePhone: '9000011111',
  currentClientId: 'GLF-C-99999',
});
assert(
  selfDup.length === 2 && selfDup.every((d) => d.matchedAgainstRole === 'self'),
  'Flags all intra-form Customer vs Nominee self-duplicate fields simultaneously'
);

// 5. Editing existing member does not self-conflict, while unique new entries pass cleanly
assert(
  !checkKycDuplicates({
    aadhaarNumber: '111122223333',
    nomineeVoterId: 'TNX9876543',
    currentClientId: 'GLF-C-10001',
  }).isDuplicate,
  'Allows editing existing customer without self-conflict'
);

assert(
  !checkKycDuplicates({
    aadhaarNumber: '999988887777',
    panNumber: 'ZZZZZ9999Z',
    voterId: 'ABC1122334',
    rationCard: '333999888777',
    phone: '9123456789',
    nomineeAadhaar: '666655554444',
    nomineePanNumber: 'YYYYY8888Y',
    nomineeVoterId: 'XYZ5566778',
    nomineeRationCard: '333111222333',
    nomineePhone: '9234567890',
    currentClientId: 'GLF-C-99999',
  }).isDuplicate,
  'Allows fresh registration when all 10 Customer + Nominee IDs/phones are unique'
);

// 6. Normalizer sanity checks
assert(normalizeAadhaar('1234 5678 9012') === '123456789012', 'Normalizes Aadhaar');
assert(normalizePan('abcde1234f') === 'ABCDE1234F', 'Normalizes PAN');
assert(normalizeVoterId('zva-0547372') === 'ZVA0547372', 'Normalizes Voter ID');
assert(normalizeSmartCard('02/g/0123456') === '02G0123456', 'Normalizes Smart Card');
assert(normalizePhone('+91 98765-43210') === '9876543210', 'Normalizes Phone');

// 7. Static wiring verification on CustomerRegistrationPage.tsx
const regPagePath = path.resolve('src/modules/customer/CustomerRegistrationPage.tsx');
const regPageSrc = fs.readFileSync(regPagePath, 'utf8');
assert(
  regPageSrc.includes('runLiveDuplicateChecks') &&
    regPageSrc.includes('duplicateNomineeMatch') &&
    regPageSrc.includes('nomineeRationCard') &&
    regPageSrc.includes('Already Exists Data — Cannot Proceed'),
  'CustomerRegistrationPage wires live & step-blocking duplicate validation for Customer and Nominee'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
