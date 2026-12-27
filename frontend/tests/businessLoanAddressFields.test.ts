import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

import {
  businessLoanService,
  formatStructuredResidentialAddress,
} from '../src/services/businessLoanService';

function run() {
  console.log('Running Business Loan structured address test...');

  // 1. Format helper trims and skips empty values
  const formatted = formatStructuredResidentialAddress({
    addressLine1: '  42A Gandhi Street ',
    addressLine2: ' Near Bus Stand ',
    city: 'Gobichettipalayam',
    district: 'Erode',
    state: 'Tamil Nadu',
  });
  assert.equal(
    formatted,
    '42A Gandhi Street, Near Bus Stand, Gobichettipalayam, Erode, Tamil Nadu'
  );

  // 2. Create application with structured address fields
  const created = businessLoanService.createApplication({
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    customerName: 'Test Merchant',
    primaryMobile: '9876543210',
    addressLine1: '42A Gandhi Street',
    addressLine2: 'Near Bus Stand',
    city: 'Gobichettipalayam',
    district: 'Erode',
    state: 'Tamil Nadu',
    pinCode: '638452',
    businessName: 'Test Traders',
    requestedAmount: 25000,
  });

  assert.equal(created.addressLine1, '42A Gandhi Street');
  assert.equal(created.addressLine2, 'Near Bus Stand');
  assert.equal(created.city, 'Gobichettipalayam');
  assert.equal(created.district, 'Erode');
  assert.equal(created.state, 'Tamil Nadu');
  assert.equal(created.pinCode, '638452');
  assert.equal(
    created.residentialAddress,
    '42A Gandhi Street, Near Bus Stand, Gobichettipalayam, Erode, Tamil Nadu'
  );

  // 3. Repeat customer lookup preserves structured fields
  const repeat = businessLoanService.findRepeatCustomerByMobile('9876543210');
  assert(repeat, 'Repeat customer should be found');
  assert.equal(repeat.addressLine1, '42A Gandhi Street');
  assert.equal(repeat.addressLine2, 'Near Bus Stand');
  assert.equal(repeat.city, 'Gobichettipalayam');
  assert.equal(repeat.district, 'Erode');
  assert.equal(repeat.state, 'Tamil Nadu');
  assert.equal(repeat.pinCode, '638452');

  // 4. Legacy application with only residentialAddress still works
  const legacy = businessLoanService.createApplication({
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    customerName: 'Legacy Customer',
    primaryMobile: '9123456789',
    residentialAddress: '12 Main Road, Erode',
    pinCode: '638001',
    businessName: 'Legacy Shop',
    requestedAmount: 15000,
  });
  assert.equal(legacy.residentialAddress, '12 Main Road, Erode');
  assert.equal(legacy.pinCode, '638001');

  // 5. Verify modal renders Address Line 1, Address Line 2, and LocationPincodeFields (PIN, City, District, State)
  const modalPath = path.resolve(
    __dirname,
    '../src/modules/loans/business/components/BusinessLoanApplicationModal.tsx'
  );
  const modalSource = fs.readFileSync(modalPath, 'utf8');
  assert(modalSource.includes('Address Line 1'), 'Modal should render Address Line 1 field');
  assert(modalSource.includes('Address Line 2'), 'Modal should render Address Line 2 field');
  assert(modalSource.includes('<LocationPincodeFields'), 'Modal should render LocationPincodeFields for PIN, City, District, State');
  assert(!modalSource.includes('Full Residential Address & PIN Code'), 'Old single-line residential address field should be replaced');

  console.log('PASSED: Business Loan structured address test');
  process.exit(0);
}

run();
