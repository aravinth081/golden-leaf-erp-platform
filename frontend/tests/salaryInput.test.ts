// ──────────────────────────────────────────────────
// Golden Leaf Finance — Salary Currency Input Test Suite
// Verifies deleting '0' cleanly, leading-zero stripping, paste handling,
// non-numeric rejection, and empty-field breakdown math safety.
// ──────────────────────────────────────────────────

declare const process: any;

import {
  sanitizeSalaryInput,
  parseSalaryAmount,
  toSalaryStringFields,
  toSalaryNumericFields,
} from '../src/utils/salaryInput';
import { calculateSalaryBreakdown } from '../src/services/roleSalaryService';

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

console.log('\n======================================================');
console.log(' RUNNING FIX PAY CURRENCY INPUT TEST SUITE');
console.log('======================================================\n');

// 1. Deleting '0' yields '' cleanly (never snaps back to '0')
assert(
  sanitizeSalaryInput('') === '' && sanitizeSalaryInput('   ') === '',
  '1. Clearing "0" produces empty string "" without snapping back to "0"'
);

// 2. Typing after '0' removes leading zeros cleanly
assert(
  sanitizeSalaryInput('05') === '5' &&
    sanitizeSalaryInput('025000') === '25000' &&
    sanitizeSalaryInput('00') === '0' &&
    sanitizeSalaryInput('0007') === '7',
  '2. Typing digits after "0" strips unnecessary leading zeros cleanly'
);

// 3. Explicit '0' remains allowed
assert(
  sanitizeSalaryInput('0') === '0',
  '3. Entering explicit "0" preserves "0"'
);

// 4. Formatted / pasted currency values sanitize cleanly
assert(
  sanitizeSalaryInput('₹25,000') === '25000' &&
    sanitizeSalaryInput('11,200 ') === '11200' &&
    sanitizeSalaryInput(' 3,360') === '3360',
  '4. Pasted formatted rupee values sanitize to clean digits'
);

// 5. Non-numeric characters and signs rejected safely
assert(
  sanitizeSalaryInput('-500') === '500' &&
    sanitizeSalaryInput('abc') === '' &&
    sanitizeSalaryInput('12a3b4') === '1234',
  '5. Non-numeric characters and minus signs rejected safely'
);

// 6. Live salary breakdown math works cleanly when fields are cleared ''
const partiallyCleared = {
  ...toSalaryStringFields({
    baseMonthly: 0,
    hraMonthly: 11200,
    specialAllowance: 7000,
    variablePayMonthly: 3000,
    pfEmployeeMonthly: 3360,
    esiEmployeeMonthly: 0,
    ptMonthly: 200,
    tdsMonthly: 1200,
  }),
  baseMonthly: '',
  hraMonthly: '',
  esiEmployeeMonthly: '',
};
const numericFromCleared = toSalaryNumericFields(partiallyCleared);
const breakdown = calculateSalaryBreakdown(numericFromCleared);
assert(
  numericFromCleared.baseMonthly === 0 &&
    numericFromCleared.hraMonthly === 0 &&
    breakdown.grossMonthly === 10000 &&
    breakdown.totalDeductions === 4760 &&
    breakdown.netSalary === 5240 &&
    breakdown.annualCtc === 120000 &&
    parseSalaryAmount('') === 0,
  '6. Empty "" salary fields compute exact Gross (10000), Deductions (4760), Net (5240), Annual CTC (120000) with zero NaN'
);

// All cleared
const allEmptyBreakdown = calculateSalaryBreakdown(
  toSalaryNumericFields({
    baseMonthly: '',
    hraMonthly: '',
    specialAllowance: '',
    variablePayMonthly: '',
    pfEmployeeMonthly: '',
    esiEmployeeMonthly: '',
    ptMonthly: '',
    tdsMonthly: '',
  })
);
assert(
  allEmptyBreakdown.grossMonthly === 0 &&
    allEmptyBreakdown.totalDeductions === 0 &&
    allEmptyBreakdown.netSalary === 0 &&
    allEmptyBreakdown.annualCtc === 0,
  '7. Fully cleared Fix Pay form computes cleanly as 0 across all totals'
);

console.log('\n======================================================');
console.log(` SUITE FINISHED: ${passed} passed, ${failed} failed`);
console.log('======================================================\n');

if (failed > 0) {
  process.exit(1);
}
