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

import { formatDobToIso, formatToStandardDob, parseDobToDate } from '../src/utils/dateUtils';
import { getReportingManagersForBranch } from '../src/services/onboardingOfferService';

function run() {
  console.log('Running Employee Onboarding Mobile, Address & DOB Calendar test...');

  const onboardingPath = path.resolve(
    __dirname,
    '../src/modules/hr/employees/EmployeeOnboardingPage.tsx'
  );
  const onboardingSource = fs.readFileSync(onboardingPath, 'utf8');

  // 1. Mobile number is strictly capped at 10 numeric digits
  assert(
    onboardingSource.includes('sanitizeTenDigitPhone') &&
      onboardingSource.includes('maxLength={10}'),
    'Onboarding mobile inputs should enforce 10-digit sanitization and maxLength={10}'
  );

  // 2. Residential address uses detailed Address Line 1, Line 2, and LocationPincodeFields (PIN, City, District, State)
  assert(onboardingSource.includes('Address Line 1 *'), 'Onboarding should include Address Line 1');
  assert(onboardingSource.includes('Address Line 2'), 'Onboarding should include Address Line 2');
  assert(
    onboardingSource.includes('<LocationPincodeFields'),
    'Onboarding should use LocationPincodeFields for PIN Code, City, District, State'
  );

  // 3. DOB uses DobInput with custom React Year/Month calendar instead of flaky native <input type="date">
  assert(onboardingSource.includes('<DobInput'), 'Onboarding Date of Birth should use DobInput');
  assert(
    !onboardingSource.includes('<Field label="Date of Birth" value={dob} onChange={setDob} type="date"'),
    'Legacy native type="date" DOB field should be replaced'
  );

  const dobInputPath = path.resolve(__dirname, '../src/components/ui/DobInput.tsx');
  const dobSource = fs.readFileSync(dobInputPath, 'utf8');
  assert(
    dobSource.includes("viewMode === 'years'") && dobSource.includes("setViewMode('months')"),
    'DobInput should provide clickable year and month selection views'
  );
  assert(
    !dobSource.includes('showPicker'),
    'DobInput should use the custom React calendar popover instead of hidden native showPicker()'
  );

  // 4. Date conversions work both ways
  assert.equal(formatToStandardDob('1995-08-15'), '15-08-1995');
  assert.equal(formatDobToIso('15-08-1995'), '1995-08-15');
  assert(parseDobToDate('15-08-1995') instanceof Date, 'Valid DD-MM-YYYY should parse cleanly');

  // 5. Branch selection resolves assigned manager for that branch (e.g., Gobi Main Branch -> VINAYAGAM)
  const gobiManagers = getReportingManagersForBranch('BR-6805');
  assert(
    gobiManagers.some((m) => m.name.toUpperCase() === 'VINAYAGAM'),
    'Selecting GOBI MAIN BRANCH (BR-6805) should surface its assigned manager'
  );
  assert(
    onboardingSource.includes('getReportingManagersForBranch(nextBranchId)'),
    'Branch selector change should update Reporting Manager list automatically'
  );

  // 6. PAN (10 chars ABCDE1234F) and Aadhaar (12 numeric digits) KYC rules enforced
  assert(
    onboardingSource.includes('sanitizePanNumber') &&
      onboardingSource.includes('maxLength={10}') &&
      onboardingSource.includes('/^[A-Z]{5}[0-9]{4}[A-Z]$/'),
    'PAN Number should enforce 10-char Indian PAN format ABCDE1234F'
  );
  assert(
    onboardingSource.includes('sanitizeAadhaarNumber') &&
      onboardingSource.includes('maxLength={12}') &&
      onboardingSource.includes('/^\\d{12}$/'),
    'Aadhaar Number should enforce 12 numeric digits only'
  );

  console.log('PASSED: Employee Onboarding Mobile, Address, Manager Lookup, KYC & DOB Calendar test');
  process.exit(0);
}

run();
