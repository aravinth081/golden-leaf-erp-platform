// Runs the firestore test with '../lib/supabase' swapped for the in-memory fake and browser globals stubbed.
const path = require('path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const et = new EventTarget();
globalThis.window = Object.assign(globalThis, { dispatchEvent: (e) => et.dispatchEvent(e), addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a) });
globalThis.sessionStorage = globalThis.localStorage;
const jiti = require('jiti')(__filename, { interopDefault: true, cache: false, requireCache: false, alias: { '../lib/supabase': path.join(__dirname, 'fakes/supabase.ts') } });
const which = process.argv[2] || 'firestoreQueryPushdown';
jiti('./' + which + '.test.ts');
