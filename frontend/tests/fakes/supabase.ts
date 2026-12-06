// In-memory fake of the parts of supabase-js that firestore.ts uses.
// Records every request so tests can assert what was pushed to the server.

export interface Row { collection: string; id: string; data: any; is_deleted: boolean; created_at?: string; updated_at: string }

export const state = {
  rows: [] as Row[],
  requests: [] as { op: string; filters: [string, string, any][]; order: [string, boolean][]; range?: [number, number]; limit?: number }[],
  listeners: [] as ((payload: any) => void)[],
  removedChannels: 0,
  channelsCreated: 0,
};

export const isSupabaseConfigured = () => true;
export const supabaseUrl = 'https://fake.supabase.co';
export const supabaseAnonKey = 'fake';

function getPath(row: Row, col: string): any {
  if (col.startsWith('data->>')) {
    const v = row.data?.[col.slice(7)];
    return v === undefined || v === null ? null : String(v);
  }
  return (row as any)[col];
}

class Query {
  private filters: [string, string, any][] = [];
  private orders: [string, boolean][] = [];
  private rangeV?: [number, number];
  private limitV?: number;
  private op: 'select' | 'upsert' | 'update' | 'delete' = 'select';
  private payload: any;
  constructor(_table: string) {}
  select() { return this; }
  eq(c: string, v: any) { this.filters.push([c, 'eq', v]); return this; }
  in(c: string, v: any[]) { this.filters.push([c, 'in', v]); return this; }
  gte(c: string, v: any) { this.filters.push([c, 'gte', v]); return this; }
  lte(c: string, v: any) { this.filters.push([c, 'lte', v]); return this; }
  gt(c: string, v: any) { this.filters.push([c, 'gt', v]); return this; }
  lt(c: string, v: any) { this.filters.push([c, 'lt', v]); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this; }
  range(a: number, b: number) { this.rangeV = [a, b]; return this; }
  limit(n: number) { this.limitV = n; return this; }
  upsert(p: any) { this.op = 'upsert'; this.payload = p; return this; }
  update(p: any) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  private run(): any[] {
    let rows = state.rows.filter((r) =>
      this.filters.every(([c, k, v]) => {
        const x = getPath(r, c);
        if (k === 'eq') return String(x) === String(v);
        if (k === 'in') return (v as any[]).map(String).includes(String(x));
        if (x === null) return false;
        if (k === 'gte') return x >= v;
        if (k === 'lte') return x <= v;
        if (k === 'gt') return x > v;
        return x < v;
      })
    );
    for (let i = this.orders.length - 1; i >= 0; i--) {
      const [c, asc] = this.orders[i];
      rows = [...rows].sort((a, b) => {
        const A = getPath(a, c) ?? '', B = getPath(b, c) ?? '';
        return A < B ? (asc ? -1 : 1) : A > B ? (asc ? 1 : -1) : 0;
      });
    }
    // Emulate Supabase's 1000-row server cap on any request without an explicit range/limit
    let max = 1000;
    if (this.limitV !== undefined) max = Math.min(max, this.limitV);
    if (this.rangeV) rows = rows.slice(this.rangeV[0], this.rangeV[1] + 1);
    return rows.slice(0, max);
  }
  maybeSingle() { return Promise.resolve({ data: this.run().find(Boolean) ?? null, error: null }); }
  then(resolve: any, reject?: any) {
    state.requests.push({ op: this.op, filters: this.filters, order: this.orders, range: this.rangeV, limit: this.limitV });
    if (this.op === 'upsert') {
      for (const p of Array.isArray(this.payload) ? this.payload : [this.payload]) {
        const i = state.rows.findIndex((r) => r.collection === p.collection && r.id === p.id);
        if (i >= 0) state.rows[i] = { ...state.rows[i], ...p }; else state.rows.push(p);
      }
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    }
    if (this.op === 'update' || this.op === 'delete') {
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    }
    return Promise.resolve({ data: this.run().map((r) => ({ data: r.data })), error: null }).then(resolve, reject);
  }
}

export const supabase = {
  from: (t: string) => new Query(t),
  channel: () => {
    state.channelsCreated++;
    const ch: any = {
      on: (_e: string, _f: any, cb: (p: any) => void) => { state.listeners.push(cb); return ch; },
      subscribe: () => ch,
    };
    return ch;
  },
  removeChannel: () => { state.removedChannels++; return Promise.resolve(); },
};
export default supabase;
