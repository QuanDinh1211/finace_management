import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/server/auth';
import { withUser } from '@/lib/server/db';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const data = await withUser(user.id, async client => {
      const result = await client.query(`
        select b.id as budget_id, bi.category_id,
          coalesce(sum(t.amount), 0) as spent
        from budgets b
        left join lateral (
          select distinct category_id from budget_items
          where budget_id = b.id and user_id = b.user_id
        ) bi on true
        left join transactions t on t.user_id = b.user_id
          and t.category_id = bi.category_id
          and t.txn_type = 'expense' and t.status = 'posted'
          and t.deleted_at is null and t.posting_date between b.start_date and b.end_date
          and t.currency = 'VND'
        where b.user_id = $1 and b.deleted_at is null and bi.category_id is not null
        group by b.id, bi.category_id
        union all
        select b.id as budget_id, null::uuid as category_id,
          coalesce(sum(t.amount), 0) as spent
        from budgets b
        left join transactions t on t.user_id = b.user_id
          and t.txn_type = 'expense' and t.status = 'posted'
          and t.deleted_at is null and t.posting_date between b.start_date and b.end_date
          and t.currency = 'VND'
        where b.user_id = $1 and b.deleted_at is null
        group by b.id`, [user.id]);
      return result.rows;
    });
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 400 });
  }
}
