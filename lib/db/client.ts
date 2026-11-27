'use client';

type Result = { data: any; error: { message: string } | null; count?: number | null };
type Filter = { column: string; op: 'eq' | 'is' | 'gte' | 'lte' | 'or'; value: unknown };

async function api(url: string, init?: RequestInit): Promise<Result> {
  try {
    const response = await fetch(url, { credentials: 'same-origin', ...init });
    const body = await response.json();
    return response.ok ? { data: body.data ?? body.user ?? null, error: null, count: body.count ?? null } : { data: null, error: { message: body.error ?? 'Request failed' } };
  } catch (error) { return { data: null, error: { message: error instanceof Error ? error.message : 'Network error' } }; }
}

class Query implements PromiseLike<Result> {
  private method = 'GET';
  private payload: Record<string, unknown> | null = null;
  private spec: { columns?: string; filters: Filter[]; orders: { column: string; ascending: boolean }[]; from?: number; to?: number; limit?: number; count?: boolean; single?: boolean; maybeSingle?: boolean } = { filters: [], orders: [] };
  constructor(private table: string) {}
  select(columns = '*', options?: { count?: string }) { this.spec.columns = columns; if (options?.count === 'exact') this.spec.count = true; return this; }
  insert(payload: Record<string, unknown>) { this.method = 'POST'; this.payload = payload; return this; }
  update(payload: Record<string, unknown>) { this.method = 'PATCH'; this.payload = payload; return this; }
  delete() { this.method = 'DELETE'; return this; }
  eq(column: string, value: unknown) { this.spec.filters.push({ column, op: 'eq', value }); return this; }
  is(column: string, value: null) { this.spec.filters.push({ column, op: 'is', value }); return this; }
  gte(column: string, value: unknown) { this.spec.filters.push({ column, op: 'gte', value }); return this; }
  lte(column: string, value: unknown) { this.spec.filters.push({ column, op: 'lte', value }); return this; }
  or(value: string) { this.spec.filters.push({ column: '', op: 'or', value }); return this; }
  order(column: string, options?: { ascending?: boolean }) { this.spec.orders.push({ column, ascending: options?.ascending !== false }); return this; }
  range(from: number, to: number) { this.spec.from = from; this.spec.to = to; return this; }
  limit(value: number) { this.spec.limit = value; return this; }
  single() { this.spec.single = true; return this; }
  maybeSingle() { this.spec.maybeSingle = true; return this; }
  private execute(): Promise<Result> {
    const url = `/api/data/${encodeURIComponent(this.table)}`;
    return this.method === 'GET'
      ? api(`${url}?q=${encodeURIComponent(JSON.stringify(this.spec))}`)
      : api(url, { method: this.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payload: this.payload, spec: this.spec }) });
  }
  then<TResult1 = Result, TResult2 = never>(onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

type User = { id: string; email: string };
const session = async (): Promise<{ data: { session: { user: User } | null }; error: { message: string } | null }> => {
  const result = await api('/api/auth/session');
  return { data: { session: result.data ? { user: result.data as User } : null }, error: result.error };
};
const auth = {
  getSession: session,
  async getUser() { const result = await session(); return { data: { user: result.data.session?.user ?? null }, error: result.error }; },
  async signInWithPassword(input: { email: string; password: string }) {
    const result = await api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    if (!result.error) window.dispatchEvent(new Event('finance-auth-change'));
    return result;
  },
  async signUp(input: { email: string; password: string }) {
    const result = await api('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    if (!result.error) window.dispatchEvent(new Event('finance-auth-change'));
    return result;
  },
  async signOut() { const result = await api('/api/auth/logout', { method: 'POST' }); window.dispatchEvent(new Event('finance-auth-change')); return result; },
  onAuthStateChange(callback: (event: string, session: { user: User } | null) => void) {
    const handler = () => { void session().then(result => callback(result.data.session ? 'SIGNED_IN' : 'SIGNED_OUT', result.data.session)); };
    window.addEventListener('finance-auth-change', handler);
    return { data: { subscription: { unsubscribe: () => window.removeEventListener('finance-auth-change', handler) } } };
  },
};

const storage = { from(_bucket: string) { return {
  async upload(path: string, file: File, _options?: { upsert?: boolean }) { const form = new FormData(); form.append('path', path); form.append('file', file); return api('/api/files', { method: 'POST', body: form }); },
  async remove(paths: string[]) { return api('/api/files', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths }) }); },
  async createSignedUrl(path: string, _seconds: number): Promise<{ data: { signedUrl: string }; error: { message: string } | null }> { return { data: { signedUrl: `/api/files?path=${encodeURIComponent(path)}` }, error: null }; },
} } };

export function createClient() {
  return { from: (table: string) => new Query(table), auth, storage, rpc: (name: string, args: Record<string, unknown>) => api(`/api/rpc/${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) }) };
}
