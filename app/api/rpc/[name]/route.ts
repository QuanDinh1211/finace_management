import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/server/auth';
import { withUser } from '@/lib/server/db';

export const runtime = 'nodejs';
const FUNCTIONS: Record<string, { sql: string; keys: string[] }> = {
  post_journal_entry: { sql: 'select post_journal_entry($1::date,$2::text,$3::uuid,$4::jsonb) as result', keys: ['p_entry_date', 'p_description', 'p_transaction_id', 'p_lines'] },
  reverse_journal_entry: { sql: 'select reverse_journal_entry($1::uuid) as result', keys: ['p_entry_id'] },
  disburse_lent_loan: { sql: 'select disburse_lent_loan($1::uuid,$2::uuid,$3::numeric,$4::date) as result', keys: ['p_loan_id', 'p_account_id', 'p_amount', 'p_date'] },
  receive_borrowed_loan: { sql: 'select receive_borrowed_loan($1::uuid,$2::uuid,$3::numeric,$4::date) as result', keys: ['p_loan_id', 'p_account_id', 'p_amount', 'p_date'] },
  record_loan_payment: { sql: 'select record_loan_payment($1::uuid,$2::uuid,$3::numeric,$4::numeric,$5::date,$6::uuid) as result', keys: ['p_loan_id', 'p_account_id', 'p_principal', 'p_interest', 'p_date', 'p_payment_id'] },
};
export async function POST(request: NextRequest, { params }: { params: { name: string } }) {
  if (process.env.APP_MODE !== 'personal') return NextResponse.json({ error: 'Chức năng tài chính cá nhân không dùng trong cơ sở dữ liệu doanh nghiệp.' }, { status: 410 });
  const fn = FUNCTIONS[params.name];
  if (!fn) return NextResponse.json({ error: 'Unknown function' }, { status: 404 });
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const args = fn.keys.map(key => key === 'p_lines' ? JSON.stringify(body[key]) : body[key] ?? null);
    const result = await withUser(user.id, async client => client.query(fn.sql, args));
    return NextResponse.json({ data: result.rows[0].result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 400 });
  }
}
