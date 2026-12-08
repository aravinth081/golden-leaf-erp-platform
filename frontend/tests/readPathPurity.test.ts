// Regression: reading investors / FDs must remain strictly isolated (no FD-into-Investor merging)
// and must not announce a change or write to the cloud on read.
declare const process: any;

import { state } from './fakes/supabase';
import { getInvestors } from '../src/services/investorService';
import { getFixedDeposits } from '../src/services/fdService';
import { invalidateQueryCache } from '../src/lib/queryCache';

let passed = 0, failed = 0;
function assert(c: boolean, name: string) { c ? (console.log(`  ✓ ${name}`), passed++) : (console.error(`  ✗ FAIL: ${name}`), failed++); }
const now = '2026-12-01T00:00:00.000Z';

async function main() {
  console.log('\n=== read-path purity & isolation (investors / FDs) ===\n');
  state.rows = [
    { collection: 'investors', id: 'i1', is_deleted: false, updated_at: now, data: { id: 'i1', investorId: 'GLF-INV-0001', fullName: 'A', pan: 'AAAAA1111A', primaryMobile: '9000000001', branchId: 'b1', investmentAmount: 500000, totalPrincipal: 500000, interestRate: 10, category: 'Senior Citizen' } },
    { collection: 'investors', id: 'i2', is_deleted: false, updated_at: now, data: { id: 'i2', investorId: 'GLF-INV-0002', fullName: 'B', pan: 'BBBBB2222B', primaryMobile: '9000000002', branchId: 'b2', investmentAmount: 250000, totalPrincipal: 250000, interestRate: 12 } },
    { collection: 'investors', id: 'cust_legacy', is_deleted: false, updated_at: now, data: { id: 'cust_legacy', investorId: 'GLF-CUST-0009', fullName: 'Legacy FD Cust', pan: 'CCCCC3333C', primaryMobile: '9000000003', branchId: 'b1', totalPrincipal: 0, recordSource: 'fd' } },
    { collection: 'fixed_deposits', id: 'f1', is_deleted: false, updated_at: now, data: { id: 'f1', investorId: 'GLF-INV-0001', status: 'Active', principal: 200000, effectiveRate: 10, branchId: 'b1' } },
  ];

  const events: string[] = [];
  const log = (e: any) => events.push(e.type);
  (globalThis as any).addEventListener('glf_investor_updated', log);
  (globalThis as any).addEventListener('glf_fd_updated', log);

  state.requests.length = 0; invalidateQueryCache();
  const first = await getInvestors();
  await getFixedDeposits();
  await new Promise((r) => setTimeout(r, 50));
  assert(first.length === 2, `pure investor directory excludes legacy FD customer records (got ${first.length})`);
  assert(first.find((i) => i.id === 'i1')!.totalPrincipal === 500000, 'investor principal remains isolated from FD amounts (stays 500000, not 200000)');
  assert(events.length === 0, `reads dispatched no update events (got ${events.length})`);

  // Repeated reads must be completely write-free.
  state.requests.length = 0; invalidateQueryCache();
  for (let i = 0; i < 5; i++) { await getInvestors(); await getFixedDeposits(); invalidateQueryCache(); }
  await new Promise((r) => setTimeout(r, 50));
  const writes = state.requests.filter((q) => q.op !== 'select');
  assert(events.length === 0, `5 repeated reads dispatched no events (got ${events.length})`);
  assert(writes.length === 0, `5 repeated reads wrote nothing to the cloud (got ${writes.length} writes)`);

  // Branch-scoped read must not clobber the all-branches cache.
  invalidateQueryCache();
  await getInvestors();
  await getInvestors('b1');
  const cached = JSON.parse((globalThis as any).localStorage.getItem('glf_investors_cache_v1'));
  assert(cached.length === 2, 'branch-scoped read keeps the full investor cache intact');

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
