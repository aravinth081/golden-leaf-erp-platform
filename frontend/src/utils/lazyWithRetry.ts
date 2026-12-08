// ──────────────────────────────────────────────────
// Golden Leaf Finance — Enterprise Resilient Lazy Loading & Route Preloader
// Automatic Exponential Retries, Chunk Error Recovery & Preload Registry
// Prevents dynamic import race conditions, chunk failures, and navigation lag
// ──────────────────────────────────────────────────

import React, { lazy, type ComponentType } from 'react';

// Registry of route component loaders for instant preloading
type ComponentFactory = () => Promise<{ default: ComponentType<any> }>;
const routeLoaderRegistry = new Map<string, ComponentFactory>();
const loadedModuleCache = new Map<string, Promise<{ default: ComponentType<any> }>>();

export const CHUNK_SYNC_STORAGE_KEY = 'glf_chunk_sync_ts';
export const CHUNK_SYNC_COOLDOWN_MS = 30000;
export const CACHE_BUST_PARAM = '_glf_v';

const MODULE_LOAD_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Loading chunk [\w\d_-]+ failed|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|not a valid JavaScript MIME type|dynamically imported module/i;

const TRANSIENT_NETWORK_ERROR_PATTERN =
  /Failed to fetch|Load failed|NetworkError|net::ERR_/i;

/**
 * Checks whether an error was caused by a failed/stale dynamic chunk or lazy module import.
 */
export function isModuleLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; message?: string };
  if (err.name === 'ChunkLoadError') return true;
  return Boolean(err.message && MODULE_LOAD_ERROR_PATTERN.test(err.message));
}

/**
 * Checks whether an error is a transient transport/network failure worth retrying briefly.
 */
export function isTransientNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { message?: string };
  return Boolean(err.message && TRANSIENT_NETWORK_ERROR_PATTERN.test(err.message));
}

/**
 * Clears cached lazy module promises so a retry performs a clean import attempt.
 */
export function clearLazyModuleCache(routeKey?: string): void {
  if (routeKey) {
    loadedModuleCache.delete(routeKey);
  } else {
    loadedModuleCache.clear();
  }
}

/**
 * Builds a cache-busted URL for navigating or reloading out of an outdated bundle.
 */
export function buildCacheBustedUrl(
  targetPath?: string,
  currentHref?: string,
  now: number = Date.now()
): string {
  const fallbackHref =
    typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'http://localhost/';
  const baseUrl = new URL(currentHref || fallbackHref);
  const resolved = targetPath ? new URL(targetPath, baseUrl) : new URL(baseUrl.href);
  resolved.searchParams.set(CACHE_BUST_PARAM, String(now));
  if (resolved.origin === baseUrl.origin) {
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  }
  return resolved.href;
}

/**
 * Removes the internal cache-bust query parameter from browser history after reload.
 */
export function stripCacheBustParamFromHistory(): void {
  try {
    if (
      typeof window === 'undefined' ||
      !window.location?.href ||
      !window.history?.replaceState
    ) {
      return;
    }
    const url = new URL(window.location.href);
    if (!url.searchParams.has(CACHE_BUST_PARAM)) return;
    url.searchParams.delete(CACHE_BUST_PARAM);
    const cleaned = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, '', cleaned);
  } catch {
    // Ignore history restriction errors
  }
}

/**
 * Returns true if automatic chunk recovery has not run within the cooldown window.
 */
export function canAutoRecoverFromChunkError(now: number = Date.now()): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(CHUNK_SYNC_STORAGE_KEY);
    if (!raw) return true;
    const lastSync = Number(raw);
    if (!Number.isFinite(lastSync)) return true;
    return now - lastSync > CHUNK_SYNC_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/**
 * Records the timestamp of the latest chunk recovery attempt in sessionStorage.
 */
export function markAutoRecoveryAttempt(now: number = Date.now()): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(CHUNK_SYNC_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage restriction errors
  }
}

async function clearServiceWorkersAndCaches(): Promise<void> {
  const tasks: Promise<unknown>[] = [];

  try {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    if (sw && typeof sw.getRegistrations === 'function') {
      tasks.push(
        sw.getRegistrations().then((registrations) =>
          Promise.allSettled(registrations.map((reg) => reg.unregister()))
        )
      );
    }
  } catch {
    // Ignore ServiceWorker lookup errors
  }

  try {
    const cacheStorage = typeof window !== 'undefined' ? window.caches : undefined;
    if (cacheStorage && typeof cacheStorage.keys === 'function') {
      tasks.push(
        cacheStorage.keys().then((keys) =>
          Promise.allSettled(keys.map((key) => cacheStorage.delete(key)))
        )
      );
    }
  } catch {
    // Ignore CacheStorage lookup errors
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

/**
 * Clears stale Service Workers and Cache Storage entries (with bounded timeout)
 * and navigates to a cache-busted URL so the browser fetches fresh HTML and chunks.
 */
export async function recoverFromChunkError(options?: {
  targetPath?: string;
  force?: boolean;
  timeoutMs?: number;
}): Promise<boolean> {
  clearLazyModuleCache();
  if (typeof window === 'undefined') return false;

  const force = Boolean(options?.force);
  if (!force && !canAutoRecoverFromChunkError()) {
    return false;
  }

  markAutoRecoveryAttempt();

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (isOnline) {
    const timeoutMs = options?.timeoutMs ?? 1500;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        clearServiceWorkersAndCaches(),
        new Promise<void>((resolve) => {
          timerId = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
    }
  }

  const nextUrl = buildCacheBustedUrl(options?.targetPath);
  try {
    if (typeof window.location?.replace === 'function') {
      window.location.replace(nextUrl);
    } else if (window.location) {
      window.location.href = nextUrl;
    }
  } catch {
    // Ignore navigation errors in non-browser environments
  }

  return true;
}

/**
 * Register a route loader factory and return a resilient lazy-loaded component
 * with progressive auto-retry on network/chunk errors.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  routeKey?: string,
  maxRetries = 2,
  delayMs = 300
): React.LazyExoticComponent<T> {
  if (routeKey) {
    routeLoaderRegistry.set(routeKey, factory as ComponentFactory);
  }

  const createRetryingPromise = (): Promise<{ default: T }> => {
    return new Promise<{ default: T }>((resolve, reject) => {
      let attempts = 0;

      const runAttempt = () => {
        attempts++;
        factory()
          .then((module) => {
            if (!module || typeof module !== 'object' || !module.default) {
              const invalidErr = new Error(
                `ChunkLoadError: Lazy module "${routeKey || 'unknown'}" resolved without a valid default export.`
              );
              invalidErr.name = 'ChunkLoadError';
              throw invalidErr;
            }
            resolve(module);
          })
          .catch((error: any) => {
            const shouldRetry =
              attempts <= maxRetries &&
              (isModuleLoadError(error) || isTransientNetworkError(error));
            if (shouldRetry) {
              const backoff = delayMs * Math.pow(1.5, attempts - 1);
              console.warn(
                `[lazyWithRetry] Retrying module "${routeKey || 'unknown'}" (${attempts}/${maxRetries}) in ${Math.round(backoff)}ms...`
              );
              setTimeout(runAttempt, backoff);
            } else {
              if (routeKey) loadedModuleCache.delete(routeKey);
              // Cleanly reject so React ErrorBoundary can handle recovery
              reject(error);
            }
          });
      };

      runAttempt();
    });
  };

  return lazy((): Promise<{ default: T }> => {
    // If already preloaded or in flight, return existing promise with eviction fallback
    if (routeKey && loadedModuleCache.has(routeKey)) {
      const cached = loadedModuleCache.get(routeKey)!;
      return cached.catch(() => {
        loadedModuleCache.delete(routeKey);
        const retryPromise = createRetryingPromise();
        loadedModuleCache.set(routeKey, retryPromise as Promise<{ default: ComponentType<any> }>);
        return retryPromise;
      }) as Promise<{ default: T }>;
    }

    const loaderPromise = createRetryingPromise();

    if (routeKey) {
      loadedModuleCache.set(routeKey, loaderPromise as Promise<{ default: ComponentType<any> }>);
    }

    return loaderPromise;
  });
}

// Hover intent debounce timer registry to prevent multi-chunk download stampedes during fast mouse navigation
const hoverPreloadTimers = new Map<string, number>();

/**
 * Preload a route component with hover-intent debouncing (150ms delay).
 * Prevents rapid cursor sweeps from triggering dozens of simultaneous chunk downloads.
 */
export function preloadRoute(routePathOrKey: string, delayMs = 150): void {
  if (!routePathOrKey || typeof window === 'undefined') return;
  const clean = routePathOrKey.replace(/^\//, '').split('?')[0];

  if (loadedModuleCache.has(clean)) return;

  if (hoverPreloadTimers.has(clean)) {
    window.clearTimeout(hoverPreloadTimers.get(clean));
  }

  const timer = window.setTimeout(() => {
    hoverPreloadTimers.delete(clean);
    const factory = routeLoaderRegistry.get(clean) || routeLoaderRegistry.get(routePathOrKey);
    if (factory && !loadedModuleCache.has(clean)) {
      const promise = factory().then((module) => {
        if (!module || typeof module !== 'object' || !module.default) {
          throw new Error(`Invalid module preload for "${routePathOrKey}"`);
        }
        return module;
      });

      // Prevent unhandled promise rejections in background while clearing stale cache on failure
      promise.catch((err) => {
        if (loadedModuleCache.get(clean) === promise) {
          loadedModuleCache.delete(clean);
        }
        console.warn(`[Preload] Module preload deferred for "${routePathOrKey}":`, err);
      });

      loadedModuleCache.set(clean, promise);
    }
  }, delayMs);

  hoverPreloadTimers.set(clean, timer);
}

/**
 * Preload an array of high-priority routes sequentially during true browser idle time
 * Staggers loading to eliminate network congestion, memory spikes, and CPU freezing.
 */
export function preloadPriorityRoutes(keys: string[]): void {
  if (typeof window === 'undefined') return;

  // Protect mobile and low-resource devices from memory exhaustion & OOM crashes (Error 39)
  const isMobile = window.innerWidth < 1024;
  const isSaveData = (navigator as any)?.connection?.saveData === true;
  if (isMobile || isSaveData) {
    // Rely exclusively on onMouseEnter / onFocus preloading
    return;
  }

  const runSequentialPreload = () => {
    // Preload one module every 1.5 seconds to keep main thread completely unblocked
    keys.forEach((key, index) => {
      setTimeout(() => {
        preloadRoute(key);
      }, (index + 1) * 1500);
    });
  };

  // Wait 4 seconds after page load before starting background preloading
  if ('requestIdleCallback' in window) {
    setTimeout(() => {
      (window as any).requestIdleCallback(runSequentialPreload, { timeout: 4000 });
    }, 3500);
  } else {
    setTimeout(runSequentialPreload, 4000);
  }
}
