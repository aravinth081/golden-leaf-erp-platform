// ──────────────────────────────────────────────────
// Golden Leaf Finance — Staff Account Creation Speed, Lock & Cache Verification Suite
// Verifies parallel cloud sync, bounded wait (< 1.2s on slow network), cache invalidation, and concurrency safety
// ──────────────────────────────────────────────────

declare const process: any;

import { supabase } from './fakes/supabase';
import { invalidateQueryCache } from '../src/lib/queryCache';
import {
  createOrUpdateStaffAccount,
  fetchStaffUsersFromSupabase,
  getStoredStaffProfiles,
} from '../src/services/staffService';
import type { AuthUser } from '../src/types/auth.types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

const adminActor: AuthUser = {
  uid: 'usr-admin-perf',
  email: 'admin@goldenleaf.finance',
  displayName: 'Master Admin',
  photoURL: null,
  phoneNumber: '+91 9840000001',
  emailVerified: true,
  customClaims: {
    role: 'admin',
    companyId: 'default',
  },
};

async function runSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING STAFF ACCOUNT CREATION PERF & CACHE SUITE');
  console.log('======================================================\n');

  const ls = (globalThis as any).localStorage;
  ls.clear();
  invalidateQueryCache();

  const originalFrom = (supabase as any).from;
  const staffTableRows = new Map<string, any>();
  const docTableRows = new Map<string, any>();
  const writeOps: Array<{ table: string; op: string; id: string }> = [];
  const selectCalls: Array<{ table: string }> = [];
  let simulatedWriteDelayMs = 0;
  const pendingBackgroundWrites: Array<Promise<unknown>> = [];

  (supabase as any).from = (table: string) => {
    let op: 'select' | 'upsert' | 'insert' | 'update' = 'select';
    let payload: any = null;

    const execute = async () => {
      if (op === 'select') {
        selectCalls.push({ table });
        if (table === 'staff_users') {
          return {
            data: Array.from(staffTableRows.values()).filter((r) => r.deleted_at === null),
            error: null,
          };
        }
        if (table === 'documents') {
          return {
            data: Array.from(docTableRows.values())
              .filter((r) => r.is_deleted === false)
              .map((r) => ({ data: r.data })),
            error: null,
          };
        }
        return { data: [], error: null };
      }

      if (simulatedWriteDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, simulatedWriteDelayMs));
      }

      if (op === 'upsert' || op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) {
          writeOps.push({ table, op, id: item?.id });
          if (table === 'staff_users') {
            staffTableRows.set(item.id, { ...item });
          } else if (table === 'documents') {
            docTableRows.set(item.id, { ...item });
          }
        }
        return { data: items, error: null };
      }

      return { data: null, error: null };
    };

    const chain: any = {
      select: () => chain,
      is: () => chain,
      eq: () => chain,
      neq: () => chain,
      or: () => chain,
      in: () => chain,
      order: () => chain,
      upsert: (p: any) => {
        op = 'upsert';
        payload = p;
        return chain;
      },
      insert: (p: any) => {
        op = 'insert';
        payload = p;
        return chain;
      },
      update: (p: any) => {
        op = 'update';
        payload = p;
        return chain;
      },
      then: (resolve: any, reject?: any) => {
        const p = execute();
        if (op !== 'select') pendingBackgroundWrites.push(p);
        return p.then(resolve, reject);
      },
    };
    return chain;
  };

  try {
    // 1. Fast create persists immediately locally & upserts both tables
    const t0Fast = Date.now();
    const created1 = await createOrUpdateStaffAccount(
      {
        name: 'Karthikeyan CM',
        username: '@glfcrkarthikeyan',
        password: 'Password@123',
        role: 'credit_manager',
        branchName: 'GOBI MAIN BRANCH',
        phone: '9876543210',
        status: 'active',
      },
      adminActor
    );
    const fastElapsed = Date.now() - t0Fast;

    const storedAfter1 = getStoredStaffProfiles();
    assert(
      storedAfter1.some((p) => p.id === created1.id && p.username === 'glfcrkarthikeyan'),
      '1. New user immediately persisted to getStoredStaffProfiles()'
    );
    assert(
      writeOps.some((w) => w.table === 'staff_users' && w.op === 'upsert' && w.id === created1.id) &&
        writeOps.some((w) => w.table === 'documents' && w.op === 'upsert' && w.id === created1.id),
      '   Both staff_users and documents written via parallel upsert'
    );
    assert(fastElapsed < 800, `   Fast creation completed quickly (${fastElapsed}ms)`);

    // 2. Slow cloud write (3000ms) resolves UI wait cleanly in < 1200ms while completing in background
    simulatedWriteDelayMs = 3000;
    const t0Slow = Date.now();
    const slowCreated = await createOrUpdateStaffAccount(
      {
        name: 'Suresh BM',
        username: 'glfbmsuresh',
        password: 'Password@123',
        role: 'branch_manager',
        branchName: 'Main Branch (Chennai)',
        phone: '9876500001',
        status: 'active',
      },
      adminActor
    );
    const slowElapsed = Date.now() - t0Slow;
    assert(
      slowElapsed < 1200,
      `2. 3000ms slow cloud write bounded smoothly (<1200ms, got ${slowElapsed}ms)`
    );
    assert(
      getStoredStaffProfiles().some((p) => p.username === 'glfbmsuresh'),
      '   Slow-cloud profile available immediately locally before background sync settles'
    );

    // Wait for background slow writes to finish cleanly before exit
    await Promise.allSettled(pendingBackgroundWrites);
    simulatedWriteDelayMs = 0;
    assert(
      staffTableRows.has(slowCreated.id) && docTableRows.has(slowCreated.id),
      '   Background Supabase writes finished persisting both tables'
    );

    // 3. Cache invalidation: seed read cache, create another user, verify immediate fetch sees new user with zero duplicates
    selectCalls.length = 0;
    await fetchStaffUsersFromSupabase();
    const initialSelectCount = selectCalls.length;
    assert(initialSelectCount === 2, `3. Initial parallel fetch queried both tables (${initialSelectCount} calls)`);

    // Create new user while cache is hot
    const created3 = await createOrUpdateStaffAccount(
      {
        name: 'Prakash CRO',
        username: 'glfcroprakash',
        password: 'Password@123',
        role: 'collection_agent',
        branchName: 'Main Branch (Chennai)',
        phone: '9876500002',
        status: 'active',
      },
      adminActor
    );
    const fetchedAfterCreate = await fetchStaffUsersFromSupabase();
    const prakashMatches = fetchedAfterCreate.filter((p) => p.username === 'glfcroprakash');
    assert(
      prakashMatches.length === 1 && prakashMatches[0].id === created3.id,
      '   fetchStaffUsersFromSupabase() immediately returns newly created user with zero duplicates'
    );

    // 4. Concurrent duplicate creation for same username produces only one profile
    await Promise.all([
      createOrUpdateStaffAccount(
        {
          name: 'Race Test User',
          username: 'racetestuser',
          password: 'Password@123',
          role: 'credit_manager',
          branchName: 'GOBI MAIN BRANCH',
          phone: '9876500099',
          status: 'active',
        },
        adminActor
      ),
      createOrUpdateStaffAccount(
        {
          name: 'Race Test User',
          username: 'racetestuser',
          password: 'Password@123',
          role: 'credit_manager',
          branchName: 'GOBI MAIN BRANCH',
          phone: '9876500099',
          status: 'active',
        },
        adminActor
      ),
    ]);
    await Promise.allSettled(pendingBackgroundWrites);
    const storedRace = getStoredStaffProfiles().filter((p) => p.username === 'racetestuser');
    assert(
      storedRace.length === 1,
      `4. Concurrent calls for same username produce strictly 1 record (got ${storedRace.length})`
    );
  } finally {
    (supabase as any).from = originalFrom;
  }

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
