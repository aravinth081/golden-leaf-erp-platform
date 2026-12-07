// Parsed-record caching, on-demand PDF loading and scroll behaviour.
declare const process: any;
declare const require: any;

import { getMonitoredLoans, getMonitoredCustomers } from '../src/services/monitoringDataService';
import { scrollBehaviorFor } from '../src/utils/scrollBehavior';

const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
function assert(c: boolean, name: string) { c ? (console.log(`  ✓ ${name}`), passed++) : (console.error(`  ✗ FAIL: ${name}`), failed++); }

const ls = (globalThis as any).localStorage;
const KEY = 'glf_monitored_loans_master';
ls.setItem(KEY, JSON.stringify([{ id: 'L1', branchId: 'b1' }, { id: 'L2', branchId: 'b2' }]));

const realParse = JSON.parse;
let parses = 0;
JSON.parse = ((...a: [string]) => { parses++; return realParse(...a); }) as typeof JSON.parse;
for (let i = 0; i < 10; i++) getMonitoredLoans();
assert(parses === 1, `10 reads of unchanged data parse once (got ${parses})`);
JSON.parse = realParse;

const copy = getMonitoredLoans();
copy.push({ id: 'X' } as any);
assert(getMonitoredLoans().length === 2, 'mutating a returned list does not change the cache');
assert(getMonitoredLoans('b1').length === 1, 'branch filter still applies');
ls.setItem(KEY, JSON.stringify([{ id: 'L3', branchId: 'b1' }]));
assert(getMonitoredLoans()[0].id === 'L3', 'a write by any code is seen on the next read');
ls.removeItem(KEY);
assert(getMonitoredLoans().length === 0 && getMonitoredCustomers().length === 0, 'removed data reads as empty');

const src = path.join(__dirname, '../src');
const offenders: string[] = [];
const walk = (dir: string) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f.name) && f.name !== 'pdfGenerator.ts') {
      const code = fs.readFileSync(p, 'utf8');
      if (/^import\s+(?!type\b)[^;]*?from\s+['"](jspdf|jspdf-autotable|[^'"]*\/pdfGenerator)['"]/m.test(code)) offenders.push(f.name);
    }
  }
};
walk(src);
assert(offenders.length === 0, `no module statically imports PDF code (${offenders.join(', ')})`);

assert(scrollBehaviorFor(false, false) === 'smooth', 'a single key press scrolls smoothly');
assert(scrollBehaviorFor(true, false) === 'auto', 'a held key does not queue animations');
assert(scrollBehaviorFor(false, true) === 'auto', 'reduced motion is respected');

console.log(`\n=== ${passed} passed, ${failed} failed ===`);
process.exit(failed ? 1 : 0);
