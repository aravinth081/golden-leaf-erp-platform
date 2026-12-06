// Verifies the perf fixes in services/firestore.ts against an in-memory fake Supabase.
declare const process: any;

import { state } from './fakes/supabase';
import { queryDocuments, listenToCollection, createDocumentWithId, updateDocument } from '../src/services/firestore';
import { invalidateQueryCache } from '../src/lib/queryCache';

let passed = 0, failed = 0;
function assert(c: boolean, name: string) { c ? (console.log(`  ✓ ${name}`), passed++) : (console.error(`  ✗ FAIL: ${name}`), failed++); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();

function seed() {
  state.rows = [];
  for (let i = 0; i < 2500; i++) {
    state.rows.push({
      collection: 'attendance', id: `a${i}`, is_deleted: false, updated_at: iso(i),
      data: { id: `a${i}`, employeeId: i % 5 === 0 ? 'E1' : 'E2', date: iso(i).slice(0, 10), createdAt: iso(i), status: 'present' },
    });
  }
  state.requests.length = 0;
  invalidateQueryCache();
}

async function main() {
  console.log('\n=== firestore.ts perf-fix verification (fake Supabase) ===\n');

  console.log('1. Server-side push-down');
  seed();
  let r = await queryDocuments<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E1' }] }, false);
  assert(r.length === 500 && r.every((x) => x.employeeId === 'E1'), 'equality filter returns exactly the 500 matching rows');
  assert(state.requests.some((q) => q.filters.some(([c, k, v]) => c === 'data->>employeeId' && k === 'eq' && v === 'E1')), 'equality filter was sent to the server');

  seed();
  r = await queryDocuments<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E1' }, { field: 'date', operator: '==', value: iso(10).slice(0, 10) }], limitCount: 1 }, false);
  assert(r.length === 1 && r[0].id === 'a10', 'employee+date lookup with limit 1 finds the right row');
  assert(state.requests.length === 1 && state.requests[0].limit === 1, 'limit 1 pushed to server (single small request)');

  seed();
  r = await queryDocuments<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E2' }, { field: 'date', operator: '>=', value: iso(100).slice(0, 10) }, { field: 'date', operator: '<=', value: iso(130).slice(0, 10) }] }, false);
  const expected = state.rows.filter((x) => x.data.employeeId === 'E2' && x.data.date >= iso(100).slice(0, 10) && x.data.date <= iso(130).slice(0, 10)).length;
  assert(r.length === expected && expected > 0, `date-range filter correct (${r.length}/${expected} rows)`);

  seed();
  r = await queryDocuments<any>('attendance', { sort: { field: 'createdAt', direction: 'desc' }, limitCount: 3 }, false);
  assert(r.length === 3 && r[0].id === 'a2499' && r[2].id === 'a2497', 'sort desc + limit 3 returns newest 3');

  seed();
  r = await queryDocuments<any>('attendance', { filters: [{ field: 'status', operator: '!=', value: 'absent' }], limitCount: 5 }, false);
  assert(r.length === 5, '!= filter (client-side only) still honours limit');
  assert(state.requests.every((q) => q.limit === undefined), 'limit NOT pushed when a filter cannot be pushed (would drop rows)');

  console.log('\n2. Pagination (no silent 1000-row cut-off)');
  seed();
  r = await queryDocuments<any>('attendance', {}, false);
  assert(r.length === 2500, `unbounded query returns all 2500 rows (got ${r.length})`);
  assert(new Set(r.map((x) => x.id)).size === 2500, 'no duplicated rows across pages');
  assert(state.requests.length === 3, `fetched in 3 pages (got ${state.requests.length})`);

  console.log('\n3. Query-shape cache key');
  seed();
  const a = await queryDocuments<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E1' }] }, false);
  const b = await queryDocuments<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E2' }] }, false);
  assert(a.every((x) => x.employeeId === 'E1') && b.every((x) => x.employeeId === 'E2'), 'different filters never share a cached result');

  console.log('\n4. localStorage no longer mirrors whole collections');
  seed();
  (globalThis as any).localStorage.clear();
  await queryDocuments<any>('attendance', {}, false);
  assert((globalThis as any).localStorage.getItem('glf_db_attendance') === null, 'reading 2500 rows writes nothing to localStorage');
  for (let i = 0; i < 350; i++) await createDocumentWithId('notes', `n${i}`, { text: 'x' } as any);
  const stored = JSON.parse((globalThis as any).localStorage.getItem('glf_db_notes'));
  assert(stored.length === 300, `local write-through cache capped at 300 (got ${stored.length})`);
  state.rows.push({ collection: 'notes', id: 'u1', is_deleted: false, updated_at: iso(1), data: { id: 'u1', name: 'cloud', n: 1 } });
  await updateDocument('notes', 'u1', { n: 2 });
  const merged = JSON.parse((globalThis as any).localStorage.getItem('glf_db_notes')).find((x: any) => x.id === 'u1');
  assert(merged && merged.name === 'cloud' && merged.n === 2, 'update of an uncached doc stores the full cloud-merged doc, not a partial');

  console.log('\n5. Realtime: shared channel + incremental patching');
  seed();
  state.listeners.length = 0; state.channelsCreated = 0; state.removedChannels = 0;
  const seen: any[][] = [];
  const unsub1 = listenToCollection<any>('attendance', { filters: [{ field: 'employeeId', operator: '==', value: 'E1' }] }, (d) => seen.push(d), false);
  const unsub2 = listenToCollection<any>('attendance', {}, () => {}, false);
  await sleep(300);
  assert(state.channelsCreated === 1, `two listeners on one collection share ONE channel (created ${state.channelsCreated})`);
  const initial = seen[seen.length - 1];
  assert(initial.length === 500, 'listener received initial filtered snapshot (500)');

  const reqBefore = state.requests.length;
  const newRow = { collection: 'attendance', id: 'new1', is_deleted: false, updated_at: iso(3000), data: { id: 'new1', employeeId: 'E1', date: '2027-01-01', createdAt: iso(3000), status: 'present' } };
  state.listeners.forEach((l) => l({ eventType: 'INSERT', new: newRow, old: {} }));
  const otherUser = { ...newRow, id: 'new2', data: { ...newRow.data, id: 'new2', employeeId: 'E2' } };
  state.listeners.forEach((l) => l({ eventType: 'INSERT', new: otherUser, old: {} }));
  await sleep(200);
  const after = seen[seen.length - 1];
  assert(after.length === 501 && after[0].id === 'new1', 'INSERT patched in without refetch (501 rows)');
  assert(!after.some((x) => x.id === 'new2'), 'row not matching the listener filter is excluded');
  assert(state.requests.length === reqBefore, `no extra downloads on realtime events (${state.requests.length - reqBefore} new requests)`);

  state.listeners.forEach((l) => l({ eventType: 'DELETE', new: {}, old: { id: 'new1' } }));
  await sleep(200);
  assert(seen[seen.length - 1].length === 500, 'DELETE removed the row incrementally');

  unsub1();
  assert(state.removedChannels === 0, 'channel kept while another listener remains');
  unsub2();
  assert(state.removedChannels === 1, 'channel removed when the last listener unsubscribes');

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
