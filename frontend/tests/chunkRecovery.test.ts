// Regression tests for production chunk-load recovery, Workbox SW caching,
// vite:preloadError propagation, and Vercel cache headers.
declare const process: any;
declare const require: any;
declare const __dirname: string;

import {
  CACHE_BUST_PARAM,
  CHUNK_SYNC_STORAGE_KEY,
  buildCacheBustedUrl,
  canAutoRecoverFromChunkError,
  isModuleLoadError,
  lazyWithRetry,
  recoverFromChunkError,
  stripCacheBustParamFromHistory,
} from '../src/utils/lazyWithRetry';

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string) {
  if (cond) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    failed++;
  }
}

async function main() {
  // ── 1. isModuleLoadError detection ──
  assert(
    isModuleLoadError(
      new TypeError(
        'Failed to fetch dynamically imported module: https://thegoldenleaffinance.com/assets/ReportViewPage-Old123.js'
      )
    ),
    'detects Chrome dynamic import failure'
  );
  assert(
    isModuleLoadError(new TypeError('Importing a module script failed.')),
    'detects Safari module script import failure'
  );
  assert(
    isModuleLoadError(
      new TypeError('error loading dynamically imported module: https://example.com/a.js')
    ),
    'detects Firefox dynamic import failure'
  );
  assert(
    isModuleLoadError(new SyntaxError("'text/html' is not a valid JavaScript MIME type.")),
    'detects HTML fallback served as JS MIME mismatch'
  );
  assert(
    isModuleLoadError(new Error('Unable to preload CSS for /assets/index-abc.css')),
    'detects Vite CSS preload error'
  );
  const chunkErr = new Error('custom missing export');
  chunkErr.name = 'ChunkLoadError';
  assert(isModuleLoadError(chunkErr), 'detects ChunkLoadError by error name');

  assert(
    !isModuleLoadError(new TypeError("Cannot read properties of undefined (reading 'map')")),
    'does not misclassify ordinary runtime TypeError as chunk error'
  );
  assert(
    !isModuleLoadError(new ReferenceError('someVar is not defined')),
    'does not misclassify ReferenceError as chunk error'
  );
  assert(!isModuleLoadError(null) && !isModuleLoadError('string'), 'ignores null/non-object errors');

  // ── 2. buildCacheBustedUrl & history stripping ──
  const builtSameRoute = buildCacheBustedUrl(
    undefined,
    'https://thegoldenleaffinance.com/reports/daily?branch=all&_glf_v=111#summary',
    2222
  );
  assert(
    builtSameRoute === '/reports/daily?branch=all&_glf_v=2222#summary',
    `buildCacheBustedUrl preserves path/params/hash and deduplicates _glf_v (got ${builtSameRoute})`
  );

  const builtTargetRoute = buildCacheBustedUrl(
    '/dashboard?role=bm#top',
    'https://thegoldenleaffinance.com/reports/daily?_glf_v=111',
    3333
  );
  assert(
    builtTargetRoute === '/dashboard?role=bm&_glf_v=3333#top',
    `buildCacheBustedUrl resolves targetPath and appends _glf_v (got ${builtTargetRoute})`
  );

  // Save & restore global browser descriptors safely
  const origLocationDesc = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const origHistoryDesc = Object.getOwnPropertyDescriptor(globalThis, 'history');
  const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const origCachesDesc = Object.getOwnPropertyDescriptor(globalThis, 'caches');

  try {
    let historyReplacedUrl = '';
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        href: `https://thegoldenleaffinance.com/dashboard?tab=1&${CACHE_BUST_PARAM}=9999#cards`,
        replace: () => {},
      },
    });
    Object.defineProperty(globalThis, 'history', {
      configurable: true,
      value: {
        state: { idx: 0 },
        replaceState: (_state: unknown, _title: string, url: string) => {
          historyReplacedUrl = url;
        },
      },
    });
    stripCacheBustParamFromHistory();
    assert(
      historyReplacedUrl === '/dashboard?tab=1#cards',
      `stripCacheBustParamFromHistory removes _glf_v cleanly (got ${historyReplacedUrl})`
    );

    historyReplacedUrl = 'UNCHANGED';
    (globalThis as any).location.href = 'https://thegoldenleaffinance.com/dashboard?tab=1#cards';
    stripCacheBustParamFromHistory();
    assert(
      historyReplacedUrl === 'UNCHANGED',
      'stripCacheBustParamFromHistory is a no-op when _glf_v is absent'
    );

    // ── 3. lazyWithRetry selective retry behavior ──
    let chunkAttempts = 0;
    const RetryComp = lazyWithRetry(async () => {
      chunkAttempts++;
      if (chunkAttempts === 1) {
        throw new TypeError('Failed to fetch dynamically imported module: /assets/chunk.js');
      }
      return { default: (() => null) as any };
    }, 'test/retry-chunk', 2, 10);

    const lazyLoaded = await (RetryComp as any)._payload._result();
    assert(chunkAttempts === 2 && Boolean(lazyLoaded), 'lazyWithRetry retries transient chunk import failures');

    let syntaxAttempts = 0;
    const FailFastComp = lazyWithRetry(async () => {
      syntaxAttempts++;
      throw new ReferenceError('broken module init');
    }, 'test/fail-fast', 2, 10);

    let caughtRefError = false;
    try {
      await (FailFastComp as any)._payload._result();
    } catch (e: any) {
      caughtRefError = e instanceof ReferenceError;
    }
    assert(
      caughtRefError && syntaxAttempts === 1,
      'lazyWithRetry does not retry non-module ReferenceError'
    );

    // ── 4. recoverFromChunkError: SW unregister, caches delete, cooldown, force, timeout ──
    (globalThis as any).sessionStorage.removeItem(CHUNK_SYNC_STORAGE_KEY);
    assert(canAutoRecoverFromChunkError(), 'auto-recovery allowed initially');

    let unregisteredCount = 0;
    const deletedCaches: string[] = [];
    const replacedUrls: string[] = [];

    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        href: 'https://thegoldenleaffinance.com/reports/daily',
        replace: (url: string) => {
          replacedUrls.push(url);
        },
      },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        serviceWorker: {
          getRegistrations: async () => [
            {
              unregister: async () => {
                unregisteredCount++;
                return true;
              },
            },
            {
              unregister: async () => {
                unregisteredCount++;
                return true;
              },
            },
          ],
        },
      },
    });
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: async () => ['workbox-precache-v2', 'app-chunks-cache'],
        delete: async (k: string) => {
          deletedCaches.push(k);
          return true;
        },
      },
    });

    const firstTriggered = await recoverFromChunkError({ timeoutMs: 200 });
    assert(firstTriggered === true, 'recoverFromChunkError runs on first chunk error');
    assert(unregisteredCount === 2, `unregisters all SW registrations (got ${unregisteredCount})`);
    assert(
      deletedCaches.length === 2 && deletedCaches.includes('app-chunks-cache'),
      `deletes all CacheStorage entries (got ${deletedCaches.join(', ')})`
    );
    assert(
      replacedUrls.length === 1 && replacedUrls[0].includes('/reports/daily?_glf_v='),
      `navigates to cache-busted current URL (got ${replacedUrls[0]})`
    );

    assert(!canAutoRecoverFromChunkError(), 'cooldown blocks immediate second auto-recovery');
    const secondTriggered = await recoverFromChunkError({ timeoutMs: 200 });
    assert(
      secondTriggered === false && replacedUrls.length === 1,
      'recoverFromChunkError skips reload when within cooldown and force is false'
    );

    const forcedTriggered = await recoverFromChunkError({
      targetPath: '/dashboard',
      force: true,
      timeoutMs: 200,
    });
    assert(
      forcedTriggered === true &&
        replacedUrls.length === 2 &&
        replacedUrls[1].startsWith('/dashboard?_glf_v='),
      `force: true bypasses cooldown and navigates to targetPath (got ${replacedUrls[1]})`
    );

    // Hung caches.delete must still resolve after timeoutMs and navigate
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: async () => ['hung-cache'],
        delete: () => new Promise<boolean>(() => {}),
      },
    });
    const startedAt = Date.now();
    const timeoutTriggered = await recoverFromChunkError({ force: true, timeoutMs: 60 });
    const elapsedMs = Date.now() - startedAt;
    assert(
      timeoutTriggered === true && elapsedMs < 400 && replacedUrls.length === 3,
      `recoverFromChunkError does not hang on stalled CacheStorage (${elapsedMs}ms)`
    );
  } finally {
    if (origLocationDesc) Object.defineProperty(globalThis, 'location', origLocationDesc);
    else delete (globalThis as any).location;
    if (origHistoryDesc) Object.defineProperty(globalThis, 'history', origHistoryDesc);
    else delete (globalThis as any).history;
    if (origNavigatorDesc) Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
    if (origCachesDesc) Object.defineProperty(globalThis, 'caches', origCachesDesc);
    else delete (globalThis as any).caches;
  }

  // ── 5. Built Workbox sw.js assertions ──
  const swPath = path.resolve(__dirname, '../dist/sw.js');
  assert(fs.existsSync(swPath), 'frontend/dist/sw.js exists');
  const swCode = fs.readFileSync(swPath, 'utf8');
  assert(
    !swCode.includes('createHandlerBoundToURL') && !swCode.includes('url:"index.html"'),
    'sw.js does NOT precache index.html or bind Cache-First NavigationRoute'
  );
  assert(
    !swCode.includes('networkTimeoutSeconds:3,') && !swCode.includes('networkTimeoutSeconds:3}'),
    'sw.js does NOT use aggressive 3s networkTimeoutSeconds on JS chunks'
  );
  assert(
    /(?:mode===["']navigate["']|["']navigate["']===[A-Za-z_$][\w$]*\.mode)/.test(swCode) &&
      swCode.includes('NetworkFirst') &&
      swCode.includes('html-pages-cache') &&
      swCode.includes('networkTimeoutSeconds:10'),
    'sw.js configures NetworkFirst for navigation requests with 10s timeout'
  );
  assert(
    swCode.includes('CacheFirst') && swCode.includes('app-assets-cache') && swCode.includes('statuses:[200]'),
    'sw.js configures CacheFirst with status-200 check for immutable /assets/* bundles'
  );

  // ── 6. main.tsx preloadError listener check ──
  const mainTsx = fs.readFileSync(path.resolve(__dirname, '../src/main.tsx'), 'utf8');
  const preloadListenerMatch = mainTsx.match(
    /window\.addEventListener\(\s*['"]vite:preloadError['"][\s\S]*?\}\s*\)\s*;/
  );
  assert(Boolean(preloadListenerMatch), 'main.tsx keeps vite:preloadError listener');
  assert(
    Boolean(preloadListenerMatch && !preloadListenerMatch[0].includes('preventDefault')),
    'main.tsx does NOT call event.preventDefault() inside vite:preloadError listener'
  );

  // ── 7. Vercel header ordering & revalidate rules ──
  for (const relPath of ['../vercel.json', '../../vercel.json']) {
    const raw = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
    const cfg = JSON.parse(raw);
    const sources = (cfg.headers || []).map((h: any) => h.source);
    const spaIdx = sources.indexOf('/((?!api/|assets/|.*\\..*).*)');
    const assetsIdx = sources.indexOf('/assets/(.*)');
    assert(
      spaIdx !== -1 && assetsIdx !== -1 && spaIdx < assetsIdx,
      `${relPath} defines SPA no-cache header before /assets/(.*)`
    );
    assert(
      sources.includes('/sw.js') && sources.includes('/registerSW.js') && sources.includes('/(index\\.html)?'),
      `${relPath} sets must-revalidate headers on index.html, sw.js, and registerSW.js`
    );
  }

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Unhandled test error:', err);
  process.exit(1);
});
