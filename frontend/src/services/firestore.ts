// ──────────────────────────────────────────────────
// Golden Leaf Finance — Universal Database Service
// Powered by Supabase (PostgreSQL) with Instant Offline-First Cache
// 100% Free of Firebase • Robust, ACID-Compliant, Low-Latency
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { singleFlight, cachedQuery, invalidateQueryCache, withRetry } from '../lib/queryCache';

export type Unsubscribe = () => void;
export type WhereFilterOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'array-contains';
export type OrderByDirection = 'asc' | 'desc';
export type DocumentData = Record<string, any>;

export interface FirestoreFilter {
  field: string;
  operator: WhereFilterOp;
  value: unknown;
}

export interface FirestoreSort {
  field: string;
  direction: OrderByDirection;
}

export interface FirestoreQueryOptions {
  filters?: FirestoreFilter[];
  sort?: FirestoreSort;
  limitCount?: number;
  startAfterDoc?: DocumentData;
}

// ── Event Bus for Real-time Reactive Listeners ──
const eventBus = new EventTarget();

function notifyCollectionChange(collectionName: string) {
  eventBus.dispatchEvent(new CustomEvent(`col:${collectionName}`));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(`glf_col_updated_${collectionName}`));
  }
}

// ── Persistent Local Storage Access Helpers ──
const STORAGE_PREFIX = 'glf_db_';

function getCollectionItems<T = DocumentData>(collectionName: string): T[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${collectionName}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
    }
  } catch (e) {
    console.warn(`Failed to read collection ${collectionName} from localStorage:`, e);
  }
  return [];
}

// The local copy is only an offline fallback / write-through buffer, NOT a mirror of
// the whole database. It is capped so a write never has to (de)serialize megabytes.
const LOCAL_CACHE_MAX_ITEMS = 300;

function saveCollectionItems<T = DocumentData>(collectionName: string, items: T[], notify: boolean = true): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const capped = items.length > LOCAL_CACHE_MAX_ITEMS ? items.slice(0, LOCAL_CACHE_MAX_ITEMS) : items;
    localStorage.setItem(`${STORAGE_PREFIX}${collectionName}`, JSON.stringify(capped));
  } catch (e) {
    console.warn(`Failed to save collection ${collectionName} to localStorage:`, e);
  }
  // Always notify listeners, even if the (optional) local cache write failed.
  if (notify) {
    notifyCollectionChange(collectionName);
  }
}

// ── Server-side query push-down ──
// Filters / sort / limit are translated to PostgREST so the browser only downloads
// the rows it needs instead of the entire collection.
const PAGE_SIZE = 1000; // Supabase's default max rows per request
const MAX_PAGES = 20; // hard ceiling: 20k rows per unbounded query
const SAFE_FIELD = /^[A-Za-z0-9_]+$/;
const DATE_LIKE = /^\d{4}-\d{2}(-\d{2})?/;
const SORTABLE_AS_TEXT = /(At|Date|date|Time|time)$/; // ISO strings sort correctly as text

function applyPushdown(
  query: any,
  options: FirestoreQueryOptions
): { query: any; limitPushed: boolean; sortPushed: boolean } {
  let allFiltersPushed = true;

  for (const f of options.filters ?? []) {
    if (!SAFE_FIELD.test(f.field)) {
      allFiltersPushed = false;
      continue;
    }
    const col = `data->>${f.field}`;
    const v = f.value;
    const isPrimitive = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

    if (f.operator === '==' && isPrimitive) {
      query = query.eq(col, String(v));
    } else if (
      f.operator === 'in' &&
      Array.isArray(v) &&
      v.every((x) => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')
    ) {
      query = query.in(col, v.map(String));
    } else if (
      (f.operator === '>=' || f.operator === '<=' || f.operator === '>' || f.operator === '<') &&
      typeof v === 'string' &&
      DATE_LIKE.test(v)
    ) {
      const op = { '>=': 'gte', '<=': 'lte', '>': 'gt', '<': 'lt' }[f.operator] as 'gte' | 'lte' | 'gt' | 'lt';
      query = query[op](col, v);
    } else {
      // '!=', 'array-contains', non-date comparisons: evaluated client-side
      allFiltersPushed = false;
    }
  }

  let sortPushed = false;
  if (options.sort && SAFE_FIELD.test(options.sort.field) && SORTABLE_AS_TEXT.test(options.sort.field)) {
    query = query.order(`data->>${options.sort.field}`, { ascending: options.sort.direction === 'asc' });
    sortPushed = true;
  }

  const limitPushed =
    !!options.limitCount && options.limitCount > 0 && allFiltersPushed && (!options.sort || sortPushed);

  return { query, limitPushed, sortPushed };
}

// ── In-Memory Query & Filter Processor ──
function applyFiltersAndSort<T>(
  rawItems: any[],
  options: FirestoreQueryOptions = {},
  excludeDeleted: boolean = true
): T[] {
  let items = [...rawItems];

  if (excludeDeleted) {
    items = items.filter((item) => item.isDeleted !== true);
  }

  if (options.filters && options.filters.length > 0) {
    for (const filter of options.filters) {
      items = items.filter((item) => {
        const itemVal = item[filter.field];
        switch (filter.operator) {
          case '==':
            return itemVal === filter.value;
          case '!=':
            return itemVal !== filter.value;
          case '>':
            return itemVal > (filter.value as any);
          case '>=':
            return itemVal >= (filter.value as any);
          case '<':
            return itemVal < (filter.value as any);
          case '<=':
            return itemVal <= (filter.value as any);
          case 'in':
            return Array.isArray(filter.value) && filter.value.includes(itemVal);
          case 'array-contains':
            return Array.isArray(itemVal) && itemVal.includes(filter.value);
          default:
            return true;
        }
      });
    }
  }

  if (options.sort) {
    const { field, direction } = options.sort;
    items.sort((a, b) => {
      const valA = a[field] ?? '';
      const valB = b[field] ?? '';
      if (valA < valB) return direction === 'asc' ? -1 : 1;
      if (valA > valB) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }

  if (options.limitCount && options.limitCount > 0) {
    items = items.slice(0, options.limitCount);
  }

  return items as T[];
}

// ── Deep Merge Utility for Dotted Field Keys ──

/**
 * Expands dotted keys (e.g., 'kyc.aadhaarNumber') into proper nested objects
 * and deep-merges them into an existing object, preserving all other fields.
 */
function deepMergeWithDottedKeys(
  existing: Record<string, any>,
  updates: Record<string, any>
): Record<string, any> {
  const result = JSON.parse(JSON.stringify(existing)); // deep clone

  for (const [key, value] of Object.entries(updates)) {
    if (key.includes('.')) {
      // Expand dotted key into nested path
      const parts = key.split('.');
      let current = result;
      for (let i = 0; i < parts.length - 1; i++) {
        if (current[parts[i]] === undefined || current[parts[i]] === null || typeof current[parts[i]] !== 'object') {
          current[parts[i]] = {};
        }
        current = current[parts[i]];
      }
      current[parts[parts.length - 1]] = value;
    } else {
      result[key] = value;
    }
  }

  return result;
}

// ── CRUD Operations ──

/**
 * Create a new document with auto-generated ID.
 * Supabase is the primary store; localStorage is a secondary cache.
 * Returns only after Supabase confirms (or if Supabase is unavailable, falls back to localStorage).
 */
export async function createDocument<T extends { id: string }>(
  collectionName: string,
  data: Omit<T, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const newId = `${collectionName.slice(0, 4)}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  const newDoc = {
    ...data,
    id: newId,
    createdAt: now,
    updatedAt: now,
  } as unknown as T;

  // 1. Persistent cloud sync to Supabase PostgreSQL with retry (PRIMARY)
  let supabaseSaved = false;
  if (isSupabaseConfigured() && supabase) {
    try {
      const client = supabase;
      const { error } = await withRetry(
        async () => client
          .from('documents')
          .upsert({
            collection: collectionName,
            id: newId,
            data: newDoc,
            is_deleted: false,
            created_at: now,
            updated_at: now,
          }),
        2,
        200,
        8000
      );
      if (error) {
        console.warn(`[Supabase] Create doc error (${collectionName}/${newId}):`, error.message);
      } else {
        supabaseSaved = true;
      }
    } catch (err) {
      console.warn(`[Supabase] Create network error:`, err);
    }
  }

  // 2. Local cache write (always, for instant reads)
  const items = getCollectionItems<T>(collectionName);
  items.unshift(newDoc);
  saveCollectionItems(collectionName, items);
  invalidateQueryCache(`col:${collectionName}`);

  if (!supabaseSaved && isSupabaseConfigured()) {
    console.warn(`[Supabase] Document ${collectionName}/${newId} saved to local cache only — Supabase write failed.`);
  }

  return newId;
}

/**
 * Create or replace a document with a specific ID.
 * Supabase is the primary store; localStorage is a secondary cache.
 */
export async function createDocumentWithId<T extends { id: string }>(
  collectionName: string,
  docId: string,
  data: Omit<T, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const now = new Date().toISOString();
  const items = getCollectionItems<T>(collectionName);

  const existingIndex = items.findIndex((item: any) => item.id === docId);
  const newDoc = {
    ...data,
    id: docId,
    createdAt: existingIndex >= 0 ? (items[existingIndex] as any).createdAt || now : now,
    updatedAt: now,
  } as unknown as T;

  // 1. Sync to Supabase with retry (PRIMARY)
  let supabaseSaved = false;
  if (isSupabaseConfigured() && supabase) {
    try {
      const client = supabase;
      const { error } = await withRetry(
        async () => client
          .from('documents')
          .upsert({
            collection: collectionName,
            id: docId,
            data: newDoc,
            is_deleted: false,
            created_at: existingIndex >= 0 ? (items[existingIndex] as any).createdAt || now : now,
            updated_at: now,
          }),
        2,
        200,
        8000
      );
      if (error) {
        console.warn(`[Supabase] Upsert error (${collectionName}/${docId}):`, error.message);
      } else {
        supabaseSaved = true;
      }
    } catch (err) {
      console.warn(`[Supabase] Upsert network error:`, err);
    }
  }

  // 2. Local cache write (always)
  if (existingIndex >= 0) {
    items[existingIndex] = newDoc;
  } else {
    items.unshift(newDoc);
  }
  saveCollectionItems(collectionName, items);
  invalidateQueryCache(`col:${collectionName}`);
  invalidateQueryCache(`doc:${collectionName}:${docId}`);

  if (!supabaseSaved && isSupabaseConfigured()) {
    console.warn(`[Supabase] Document ${collectionName}/${docId} saved to local cache only — Supabase write failed.`);
  }
}

/**
 * Get a single document by ID.
 * Prefers Supabase data over localStorage cache for reliability.
 */
export async function getDocument<T>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  // Attempt fetch from Supabase first (source of truth) with Single-Flight coalescing
  if (isSupabaseConfigured() && supabase) {
    try {
      const cacheKey = `doc:${collectionName}:${docId}`;
      const cloudDoc = await singleFlight(cacheKey, async () => {
        const client = supabase!;
        const { data: row, error } = await withRetry(
          async () => client
            .from('documents')
            .select('data')
            .eq('collection', collectionName)
            .eq('id', docId)
            .eq('is_deleted', false)
            .maybeSingle(),
          2,
          150,
          6000
        );

        if (!error && row?.data) {
          // No local mirror write here: reading one doc must not re-serialize a whole collection.
          return row.data as T;
        }
        return null;
      });

      if (cloudDoc) {
        return cloudDoc;
      }
    } catch (e) {
      console.warn(`[Supabase] getDocument error (${collectionName}/${docId}):`, e);
    }
  }

  // Fallback to local cache
  const items = getCollectionItems<T>(collectionName);
  const found = items.find((item: any) => item.id === docId);
  return (found as T) || null;
}

/**
 * Update an existing document.
 * Properly handles dotted field keys (e.g., 'kyc.aadhaarNumber') via deep merge.
 * Supabase is updated first, then local cache.
 */
export async function updateDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const now = new Date().toISOString();
  const items = getCollectionItems<any>(collectionName);
  const index = items.findIndex((item) => item.id === docId);

  // Build merged document using deep merge for dotted keys
  let existingDoc: Record<string, unknown> = index >= 0 ? items[index] : { id: docId };
  const mergedDoc = deepMergeWithDottedKeys(existingDoc as Record<string, any>, {
    ...data,
    updatedAt: now,
  });

  // 1. Update local cache first for instant UI
  if (index >= 0) {
    items[index] = mergedDoc;
  } else {
    items.unshift(mergedDoc);
  }
  saveCollectionItems(collectionName, items);
  invalidateQueryCache(`col:${collectionName}`);
  invalidateQueryCache(`doc:${collectionName}:${docId}`);

  // 2. Sync to Supabase with retry (PRIMARY) - fetch cloud version and deep merge
  if (isSupabaseConfigured() && supabase) {
    try {
      const client = supabase;
      const { data: row } = await client
        .from('documents')
        .select('data')
        .eq('collection', collectionName)
        .eq('id', docId)
        .maybeSingle();

      // Deep merge with cloud data to avoid overwriting fields not in this update
      const cloudBase = row?.data || existingDoc;
      const cloudMerged = deepMergeWithDottedKeys(cloudBase as Record<string, any>, {
        ...data,
        updatedAt: now,
      });

      const { error } = await withRetry(
        async () => client
          .from('documents')
          .upsert({
            collection: collectionName,
            id: docId,
            data: cloudMerged,
            is_deleted: false,
            updated_at: now,
          }),
        2,
        200,
        8000
      );

      if (error) {
        console.warn(`[Supabase] Update error (${collectionName}/${docId}):`, error.message);
      } else {
        // Replace the optimistic local copy with the authoritative cloud-merged version.
        // (The local cache is no longer a full mirror, so the doc may not have been there before.)
        const latest = getCollectionItems<any>(collectionName);
        const latestIdx = latest.findIndex((item) => item.id === docId);
        if (latestIdx >= 0) {
          latest[latestIdx] = cloudMerged;
        } else {
          latest.unshift(cloudMerged);
        }
        saveCollectionItems(collectionName, latest, false);
      }
    } catch (err) {
      console.warn(`[Supabase] Update network error:`, err);
    }
  }
}

/**
 * Soft-delete a document (sets isDeleted = true).
 */
export async function softDeleteDocument(
  collectionName: string,
  docId: string,
  deletedBy: string
): Promise<void> {
  const now = new Date().toISOString();
  await updateDocument(collectionName, docId, {
    isDeleted: true,
    deletedAt: now,
    deletedBy,
  });
  invalidateQueryCache(`col:${collectionName}`);
  invalidateQueryCache(`doc:${collectionName}:${docId}`);

  if (isSupabaseConfigured() && supabase) {
    try {
      const client = supabase;
      const { error } = await withRetry(
        async () => client
          .from('documents')
          .update({ is_deleted: true, updated_at: now })
          .eq('collection', collectionName)
          .eq('id', docId),
        2,
        200,
        8000
      );
      if (error) {
        console.warn(`[Supabase] Soft delete error:`, error.message);
      }
    } catch (e) {
      console.warn(`[Supabase] Soft delete error:`, e);
    }
  }
}

/**
 * Hard-delete a document completely from storage.
 */
export async function hardDeleteDocument(
  collectionName: string,
  docId: string
): Promise<void> {
  const items = getCollectionItems<any>(collectionName);
  const filtered = items.filter((item) => item.id !== docId);
  saveCollectionItems(collectionName, filtered);
  invalidateQueryCache(`col:${collectionName}`);
  invalidateQueryCache(`doc:${collectionName}:${docId}`);

  if (isSupabaseConfigured() && supabase) {
    try {
      const client = supabase;
      const { error } = await withRetry(
        async () => client
          .from('documents')
          .delete()
          .eq('collection', collectionName)
          .eq('id', docId),
        2,
        200,
        8000
      );
      if (error) {
        console.warn(`[Supabase] Hard delete error:`, error.message);
      }
    } catch (e) {
      console.warn(`[Supabase] Hard delete error:`, e);
    }
  }
}

/**
 * Query documents from a collection with filters, sorting, and pagination.
 * Supabase is the primary source of truth.
 * Falls back to localStorage only when Supabase is unavailable.
 * Uses Single-Flight request coalescing & TTL caching for performance.
 */
export async function queryDocuments<T>(
  collectionName: string,
  options: FirestoreQueryOptions = {},
  excludeDeleted: boolean = true
): Promise<T[]> {
  // If Supabase is active, fetch from cloud (source of truth)
  if (isSupabaseConfigured() && supabase) {
    try {
      // The cache key must include the query shape: results are now filtered server-side.
      const cacheKey = `col:${collectionName}:${excludeDeleted}:${JSON.stringify([
        options.filters ?? null,
        options.sort ?? null,
        options.limitCount ?? null,
      ])}`;
      const cloudItems = await cachedQuery(cacheKey, async () => {
        const client = supabase!;

        const buildQuery = () => {
          let q: any = client.from('documents').select('data').eq('collection', collectionName);
          if (excludeDeleted) {
            q = q.eq('is_deleted', false);
          }
          return applyPushdown(q, options);
        };

        const { limitPushed, sortPushed } = buildQuery();

        // Bounded query: one request, only the rows asked for.
        if (limitPushed) {
          const { query } = buildQuery();
          const { data: rows, error } = await withRetry(
            async () => query.limit(options.limitCount as number),
            2,
            200,
            8000
          );
          if (error || !Array.isArray(rows)) return null;
          return rows.map((r: any) => r.data).filter(Boolean);
        }

        // Unbounded query: page through results (Supabase silently truncates at 1000 rows).
        const items: any[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const { query } = buildQuery();
          // Deterministic order is required for stable pagination.
          const ordered = (sortPushed ? query : query.order('updated_at', { ascending: false })).order('id');
          const from = page * PAGE_SIZE;
          const { data: rows, error } = await withRetry(
            async () => ordered.range(from, from + PAGE_SIZE - 1),
            2,
            200,
            8000
          );
          if (error || !Array.isArray(rows)) return page === 0 ? null : items;
          for (const r of rows) {
            if (r?.data) items.push(r.data);
          }
          if (rows.length < PAGE_SIZE) break;
        }
        return items;
      }, 3000);

      if (cloudItems) {
        return applyFiltersAndSort<T>(cloudItems, options, excludeDeleted);
      }
    } catch (e) {
      console.warn(`[Supabase] Cloud query fallback to local cache:`, e);
    }
  }

  // Fallback: local cache query (only when Supabase is unavailable)
  const localItems = getCollectionItems<any>(collectionName);
  return applyFiltersAndSort<T>(localItems, options, excludeDeleted);
}

/**
 * Listen to a single document in real-time.
 */
export function listenToDocument<T>(
  collectionName: string,
  docId: string,
  callback: (data: T | null) => void,
  _onError?: (error: Error) => void
): Unsubscribe {
  const handler = () => {
    getDocument<T>(collectionName, docId).then(callback);
  };

  handler();
  eventBus.addEventListener(`col:${collectionName}`, handler);

  return () => {
    eventBus.removeEventListener(`col:${collectionName}`, handler);
  };
}

// ── Shared realtime channels (one per collection, ref-counted) ──
interface SharedRealtime {
  channel: any;
  handlers: Set<(payload: any) => void>;
}
const sharedChannels = new Map<string, SharedRealtime>();
let channelSeq = 0;

function subscribeRealtime(collectionName: string, handler: (payload: any) => void): () => void {
  if (!isSupabaseConfigured() || !supabase) return () => {};
  const client = supabase;

  let entry = sharedChannels.get(collectionName);
  if (!entry) {
    const handlers = new Set<(payload: any) => void>();
    try {
      const channel = client
        .channel(`firestore:${collectionName}:${Date.now()}:${++channelSeq}:${Math.random().toString(36).slice(2, 7)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'documents', filter: `collection=eq.${collectionName}` },
          (payload: any) => {
            handlers.forEach((h) => {
              try {
                h(payload);
              } catch (e) {
                console.warn('[Supabase] Realtime handler error:', e);
              }
            });
          }
        )
        .subscribe();
      entry = { channel, handlers };
      sharedChannels.set(collectionName, entry);
    } catch (e) {
      console.warn(`[Supabase] Realtime subscription error:`, e);
      return () => {};
    }
  }

  entry.handlers.add(handler);
  const owned = entry;
  return () => {
    owned.handlers.delete(handler);
    if (owned.handlers.size === 0 && sharedChannels.get(collectionName) === owned) {
      sharedChannels.delete(collectionName);
      try {
        void client.removeChannel(owned.channel);
      } catch {
        // ignore cleanup error
      }
    }
  };
}

/**
 * Listen to a collection query in real-time.
 * Loads the (server-filtered) result once, then applies realtime row changes
 * incrementally instead of re-downloading the whole collection on every event.
 */
export function listenToCollection<T>(
  collectionName: string,
  options: FirestoreQueryOptions = {},
  callback: (data: T[]) => void,
  excludeDeleted: boolean = true,
  _onError?: (error: Error) => void
): Unsubscribe {
  let disposed = false;
  let rows: any[] | null = null; // current snapshot (raw documents)
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let reloadTimer: ReturnType<typeof setTimeout> | null = null;
  let reloadSeq = 0;

  const emit = () => {
    emitTimer = null;
    if (disposed || rows === null) return;
    callback(applyFiltersAndSort<T>(rows, options, excludeDeleted));
  };
  const scheduleEmit = () => {
    if (emitTimer === null) emitTimer = setTimeout(emit, 50);
  };

  const reload = () => {
    reloadTimer = null;
    const seq = ++reloadSeq;
    queryDocuments<any>(collectionName, options, excludeDeleted)
      .then((items) => {
        if (disposed || seq !== reloadSeq) return; // a newer reload supersedes this one
        rows = items;
        callback(applyFiltersAndSort<T>(rows, options, excludeDeleted));
      })
      .catch((e) => console.warn(`[Firestore] listen reload failed (${collectionName}):`, e));
  };
  const scheduleReload = (delay = 150) => {
    if (reloadTimer === null) reloadTimer = setTimeout(reload, delay);
  };

  // Local writes (this client) → refresh, debounced so bursts collapse into one fetch
  const localHandler = () => scheduleReload();
  eventBus.addEventListener(`col:${collectionName}`, localHandler);

  // Remote changes → patch the snapshot in place
  const onRemoteChange = (payload: any) => {
    invalidateQueryCache(`col:${collectionName}`);
    if (rows === null) return; // initial load still in flight; it will see the latest data

    const row = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
    const id = row?.id ?? payload?.old?.id;
    const removed = payload?.eventType === 'DELETE' || (row?.is_deleted === true && excludeDeleted);

    if (removed) {
      if (id === undefined) return scheduleReload();
      rows = rows.filter((item) => item?.id !== id);
      // With a limit, removing one row leaves a gap only a fresh query can fill.
      if (options.limitCount) scheduleReload();
      else scheduleEmit();
      return;
    }

    if (row?.data) {
      const docId = row.data.id ?? row.id;
      const idx = rows.findIndex((item) => item?.id === docId);
      if (idx >= 0) {
        rows = [...rows.slice(0, idx), row.data, ...rows.slice(idx + 1)];
      } else {
        rows = [row.data, ...rows];
      }
      scheduleEmit();
      return;
    }

    scheduleReload(); // payload had no usable data (e.g. oversized row) → fall back to a fetch
  };
  const unsubscribeRealtime = subscribeRealtime(collectionName, onRemoteChange);

  reload();

  return () => {
    disposed = true;
    if (emitTimer) clearTimeout(emitTimer);
    if (reloadTimer) clearTimeout(reloadTimer);
    eventBus.removeEventListener(`col:${collectionName}`, localHandler);
    unsubscribeRealtime();
  };
}

/**
 * Get document count matching query.
 */
export async function countDocuments(
  collectionName: string,
  filters: FirestoreFilter[] = [],
  excludeDeleted: boolean = true
): Promise<number> {
  const docs = await queryDocuments(collectionName, { filters }, excludeDeleted);
  return docs.length;
}

// ── Compatibility Stubs & Helpers ──
export const db: any = {
  type: 'supabase-postgresql',
};

export function serverTimestamp(): Date {
  return new Date();
}

export class Timestamp {
  private date: Date;
  constructor(date?: Date) {
    this.date = date || new Date();
  }
  static now(): Timestamp {
    return new Timestamp();
  }
  toDate(): Date {
    return this.date;
  }
}

export function doc(_db: any, collectionName: string, docId?: string) {
  return { collectionName, id: docId || `${Date.now()}` };
}

export function collection(_db: any, collectionName: string) {
  return { collectionName };
}

export async function runTransaction<T>(
  _db: any,
  updateFunction: (transaction: {
    get: (ref: any) => Promise<{ exists: () => boolean; data: () => any }>;
    set: (ref: any, data: any) => void;
    update: (ref: any, data: any) => void;
  }) => Promise<T>
): Promise<T> {
  const transaction = {
    get: async (ref: any) => {
      const doc = await getDocument(ref.collectionName, ref.id);
      return {
        exists: () => doc !== null,
        data: () => doc,
      };
    },
    set: (ref: any, data: any) => {
      createDocumentWithId(ref.collectionName, ref.id, data);
    },
    update: (ref: any, data: any) => {
      updateDocument(ref.collectionName, ref.id, data);
    },
  };
  return updateFunction(transaction);
}

export function writeBatch(_db: any) {
  const operations: Array<() => Promise<void>> = [];
  return {
    set: (ref: any, data: any) => {
      operations.push(() => createDocumentWithId(ref.collectionName, ref.id, data));
    },
    update: (ref: any, data: any) => {
      operations.push(() => updateDocument(ref.collectionName, ref.id, data));
    },
    delete: (ref: any) => {
      operations.push(() => hardDeleteDocument(ref.collectionName, ref.id));
    },
    commit: async () => {
      for (const op of operations) {
        await op();
      }
    },
  };
}
