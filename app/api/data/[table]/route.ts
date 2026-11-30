import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/server/auth';
import { withUser } from '@/lib/server/db';

export const runtime = 'nodejs';

const TABLES = new Set([
  'currencies', 'user_settings', 'financial_accounts', 'transaction_categories', 'chart_of_accounts',
  'transactions', 'journal_entries', 'journal_lines', 'assets', 'asset_valuations', 'loans',
  'loan_payments', 'loan_disbursements', 'loan_receipts', 'investments', 'investment_transactions', 'budgets',
  'budget_items', 'financial_goals', 'goal_contributions', 'documents', 'recurring_transactions',
  'financial_periods', 'audit_logs', 'reconciliation_records', 'v_account_balances',
  'v_gl_balances', 'v_monthly_flow',
]);
const VIEWS = new Set(['v_account_balances', 'v_gl_balances', 'v_monthly_flow']);
const READ_ONLY = new Set(['currencies', 'journal_entries', 'journal_lines', 'loan_disbursements', 'loan_receipts', 'loan_payments', 'audit_logs', 'v_account_balances', 'v_gl_balances', 'v_monthly_flow']);
type Filter = { column: string; op: 'eq' | 'is' | 'gte' | 'lte' | 'or'; value: unknown };
type QuerySpec = { columns?: string; filters?: Filter[]; orders?: { column: string; ascending: boolean }[]; from?: number; to?: number; limit?: number; count?: boolean; single?: boolean; maybeSingle?: boolean };
const ident = (value: string) => {
  if (!/^[a-z][a-z0-9_]*$/.test(value)) throw new Error('Invalid identifier');
  return `"${value}"`;
};

function where(spec: QuerySpec, userId: string, table: string) {
  const values: unknown[] = [];
  const clauses: string[] = [];
  if (table !== 'currencies') { values.push(userId); clauses.push(`${table === 'user_settings' ? 'id' : 'user_id'} = $${values.length}`); }
  for (const filter of spec.filters ?? []) {
    if (filter.op === 'or') {
      const parts = String(filter.value).split(',').map(part => {
        const match = part.match(/^([a-z][a-z0-9_]*)\.eq\.(.+)$/);
        if (!match) throw new Error('Invalid OR filter');
        values.push(match[2]); return `${ident(match[1])} = $${values.length}`;
      });
      clauses.push(`(${parts.join(' or ')})`);
    } else if (filter.op === 'is') {
      if (filter.value !== null) throw new Error('Invalid IS filter');
      clauses.push(`${ident(filter.column)} is null`);
    } else {
      values.push(filter.value);
      const op = { eq: '=', gte: '>=', lte: '<=' }[filter.op];
      clauses.push(`${ident(filter.column)} ${op} $${values.length}`);
    }
  }
  return { sql: clauses.length ? ` where ${clauses.join(' and ')}` : '', values };
}

function projection(table: string, columns: string | undefined) {
  const requested = columns ?? '*';
  const relation = table === 'transactions' && requested.includes('transaction_categories(name)')
    ? ', (select json_build_object(\'name\', c.name) from transaction_categories c where c.id = t.category_id and c.user_id = t.user_id) as transaction_categories'
    : table === 'journal_entries' && requested.includes('journal_lines(*)')
      ? ', coalesce((select json_agg(l order by l.line_no) from journal_lines l where l.entry_id = t.id and l.user_id = t.user_id), \'[]\'::json) as journal_lines'
      : table === 'journal_lines' && requested.includes('journal_entries(')
        ? ', (select json_build_object(\'entry_no\', e.entry_no, \'entry_date\', e.entry_date, \'description\', e.description, \'status\', e.status) from journal_entries e where e.id = t.entry_id and e.user_id = t.user_id) as journal_entries'
        : '';
  const basic = requested.replace(/,?\s*(transaction_categories\(name\)|journal_lines\(\*\)|journal_entries\([^)]*\))/g, '').trim() || '*';
  if (basic === '*') return `t.*${relation}`;
  return basic.split(',').map(c => `t.${ident(c.trim())}`).join(', ') + relation;
}

async function handle(request: NextRequest, table: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE') {
  if (!TABLES.has(table)) return NextResponse.json({ error: 'Unknown table' }, { status: 404 });
  if (method !== 'GET' && READ_ONLY.has(table)) return NextResponse.json({ error: 'Read only' }, { status: 405 });
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = method === 'GET' ? null : await request.json();
    const spec: QuerySpec = method === 'GET'
      ? JSON.parse(request.nextUrl.searchParams.get('q') ?? '{}') : body.spec ?? {};
    const { sql, values } = where(spec, user.id, table);
    if ((method === 'PATCH' || method === 'DELETE') && !(spec.filters ?? []).length) throw new Error('Write requires a filter');
    const data = await withUser(user.id, async client => {
      if (method === 'GET') {
        const count = spec.count ? Number((await client.query(`select count(*) from ${ident(table)}${sql}`, values)).rows[0].count) : null;
        const orders = (spec.orders ?? []).map(o => `t.${ident(o.column)} ${o.ascending ? 'asc' : 'desc'}`).join(', ');
        const orderSql = orders ? ` order by ${orders}` : '';
        const from = Math.max(0, Number(spec.from ?? 0));
        const size = spec.to !== undefined ? Math.max(0, Number(spec.to) - from + 1) : spec.limit ?? 1000;
        const result = await client.query(`select ${projection(table, spec.columns)} from ${ident(table)} t${sql}${orderSql} limit ${Math.min(size, 1000)} offset ${from}`, values);
        return { rows: result.rows, count };
      }
      if (method === 'POST') {
        const payload = body.payload as Record<string, unknown>;
        const keys = Object.keys(payload).filter(key => key !== 'user_id' && key !== 'id');
        if (!keys.length) throw new Error('Empty payload');
        const params = keys.map(key => payload[key]);
        if (table !== 'user_settings') { keys.push('user_id'); params.push(user.id); }
        const result = await client.query(`insert into ${ident(table)} (${keys.map(ident).join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning *`, params);
        return { rows: result.rows, count: null };
      }
      if (table === 'transactions') {
        const selected = await client.query(`select id from transactions${sql}`, values);
        if (selected.rows.length) {
          const linked = await client.query("select 1 from transactions where id = any($1::uuid[]) and code like 'LOANPAY-%' limit 1",
            [selected.rows.map(row => row.id)]);
          if (linked.rowCount) throw new Error('Giao dịch thanh toán khoản vay được quản lý tại Công nợ, không sửa hoặc xóa tại đây');
        }
      }
      if (method === 'PATCH') {
        const payload = body.payload as Record<string, unknown>;
        const keys = Object.keys(payload).filter(key => key !== 'user_id' && key !== 'id');
        if (!keys.length) throw new Error('Empty payload');
        const result = await client.query(`update ${ident(table)} set ${keys.map((key, i) => `${ident(key)} = $${values.length + i + 1}`).join(', ')}${sql} returning *`, [...values, ...keys.map(key => payload[key])]);
        return { rows: result.rows, count: null };
      }
      const result = await client.query(`delete from ${ident(table)}${sql} returning *`, values);
      return { rows: result.rows, count: null };
    });
    const row = data.rows[0] ?? null;
    if (spec.single && !row) return NextResponse.json({ error: 'No rows found' }, { status: 404 });
    return NextResponse.json({ data: spec.single || spec.maybeSingle ? row : data.rows, count: data.count });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 400 });
  }
}

export async function GET(request: NextRequest, { params }: { params: { table: string } }) { return handle(request, params.table, 'GET'); }
export async function POST(request: NextRequest, { params }: { params: { table: string } }) { return handle(request, params.table, 'POST'); }
export async function PATCH(request: NextRequest, { params }: { params: { table: string } }) { return handle(request, params.table, 'PATCH'); }
export async function DELETE(request: NextRequest, { params }: { params: { table: string } }) { return handle(request, params.table, 'DELETE'); }
