import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/server/auth';
import { withUser } from '@/lib/server/db';

export const runtime = 'nodejs';

const required = (value: unknown, name: string, max = 255) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${name} không hợp lệ`);
  return value.trim();
};
const optional = (value: unknown, max = 255) => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > max) throw new Error('Giá trị không hợp lệ');
  return value.trim() || null;
};
const date = (value: unknown) => {
  const text = required(value, 'Ngày', 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) throw new Error('Ngày không hợp lệ');
  return text;
};

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const data = await withUser(user.id, async client => {
      const [profile, counterparties, accounts, vouchers, trial, receivables, periods] = await Promise.all([
        client.query('select * from business_profile where user_id = $1', [user.id]),
        client.query('select * from business_counterparties where user_id = $1 order by name', [user.id]),
        client.query("select id, code, name, group_type from chart_of_accounts where user_id = $1 and is_active and deleted_at is null order by code", [user.id]),
        client.query(`select v.*, c.name as counterparty_name,
          coalesce((select json_agg(json_build_object('line_no', l.line_no, 'account_id', l.account_id,
             'code', a.code, 'account_name', a.name, 'dc', l.dc, 'amount', l.amount, 'description', l.description)
             order by l.line_no)
           from business_voucher_lines l join chart_of_accounts a on a.id = l.account_id
           where l.voucher_id = v.id and l.user_id = v.user_id), '[]'::json) as lines
          from business_vouchers v left join business_counterparties c on c.id = v.counterparty_id
          where v.user_id = $1 order by v.voucher_date desc, v.created_at desc limit 100`, [user.id]),
        client.query(`select a.id, a.code, a.name, a.group_type,
          coalesce(sum(l.amount) filter (where l.dc = 'debit'), 0) as debit,
          coalesce(sum(l.amount) filter (where l.dc = 'credit'), 0) as credit
          from chart_of_accounts a
          left join journal_lines l on l.account_id = a.id and l.user_id = a.user_id
          left join journal_entries e on e.id = l.entry_id and e.user_id = a.user_id
          where a.user_id = $1 and a.deleted_at is null
          group by a.id order by a.code`, [user.id]),
        client.query(`select c.id, c.name,
          coalesce(sum(case when a.code = '131' and l.dc = 'debit' then l.amount
                            when a.code = '131' and l.dc = 'credit' then -l.amount else 0 end), 0) as receivable,
          coalesce(sum(case when a.code = '331' and l.dc = 'credit' then l.amount
                            when a.code = '331' and l.dc = 'debit' then -l.amount else 0 end), 0) as payable
          from business_counterparties c
          left join business_vouchers v on v.counterparty_id = c.id and v.user_id = c.user_id and v.status = 'posted'
          left join business_voucher_lines l on l.voucher_id = v.id and l.user_id = c.user_id
          left join chart_of_accounts a on a.id = l.account_id and a.user_id = c.user_id
          where c.user_id = $1 group by c.id order by c.name`, [user.id]),
        client.query("select period_key, is_closed from financial_periods where user_id = $1 and period_type = 'month' order by period_key desc limit 24", [user.id]),
      ]);
      return { profile: profile.rows[0] ?? null, counterparties: counterparties.rows, accounts: accounts.rows, vouchers: vouchers.rows, trial: trial.rows, receivables: receivables.rows, periods: periods.rows };
    });
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const result = await withUser(user.id, async client => {
      if (body.action === 'profile') {
        const legalName = required(body.legal_name, 'Tên doanh nghiệp');
        const month = Number(body.fiscal_year_start_month ?? 1);
        if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('Tháng bắt đầu năm tài chính không hợp lệ');
        const saved = await client.query(`insert into business_profile
          (user_id, legal_name, tax_code, address, fiscal_year_start_month)
          values ($1,$2,$3,$4,$5) on conflict (user_id) do update
          set legal_name = excluded.legal_name, tax_code = excluded.tax_code,
          address = excluded.address, fiscal_year_start_month = excluded.fiscal_year_start_month,
          updated_at = now() returning *`,
          [user.id, legalName, optional(body.tax_code, 30), optional(body.address, 500), month]);
        const defaults: [string, string, string, string][] = [
          ['111', 'Tiền mặt', 'asset', 'debit'], ['112', 'Tiền gửi ngân hàng', 'asset', 'debit'],
          ['131', 'Phải thu của khách hàng', 'asset', 'debit'], ['133', 'Thuế GTGT được khấu trừ', 'asset', 'debit'],
          ['152', 'Nguyên liệu, vật liệu', 'asset', 'debit'], ['156', 'Hàng hóa', 'asset', 'debit'],
          ['211', 'Tài sản cố định', 'asset', 'debit'], ['214', 'Hao mòn tài sản cố định', 'asset', 'credit'],
          ['331', 'Phải trả cho người bán', 'liability', 'credit'], ['333', 'Thuế và các khoản phải nộp Nhà nước', 'liability', 'credit'],
          ['334', 'Phải trả người lao động', 'liability', 'credit'], ['411', 'Vốn đầu tư của chủ sở hữu', 'equity', 'credit'],
          ['421', 'Lợi nhuận sau thuế chưa phân phối', 'equity', 'credit'], ['511', 'Doanh thu bán hàng và cung cấp dịch vụ', 'income', 'credit'],
          ['632', 'Giá vốn hàng bán', 'expense', 'debit'], ['642', 'Chi phí quản lý kinh doanh', 'expense', 'debit'],
          ['811', 'Chi phí khác', 'expense', 'debit'],
        ];
        for (const [code, name, group, side] of defaults) {
          await client.query(`insert into chart_of_accounts
            (user_id, code, name, group_type, normal_side, is_system)
            values ($1,$2,$3,$4,$5,true) on conflict (user_id, code) do nothing`,
            [user.id, code, name, group, side]);
        }
        return saved.rows[0];
      }
      if (body.action === 'account') {
        const code = required(body.code, 'Mã tài khoản', 20);
        if (!/^\d{3,10}$/.test(code)) throw new Error('Mã tài khoản phải gồm 3–10 chữ số');
        const group = required(body.group_type, 'Nhóm tài khoản', 20);
        if (!['asset', 'liability', 'equity', 'income', 'expense'].includes(group)) throw new Error('Nhóm tài khoản không hợp lệ');
        const side = required(body.normal_side, 'Bên số dư', 10);
        if (!['debit', 'credit'].includes(side)) throw new Error('Bên số dư không hợp lệ');
        const saved = await client.query(`insert into chart_of_accounts
          (user_id, code, name, group_type, normal_side)
          values ($1,$2,$3,$4,$5) returning *`,
          [user.id, code, required(body.name, 'Tên tài khoản'), group, side]);
        return saved.rows[0];
      }
      if (body.action === 'period') {
        const key = required(body.period_key, 'Kỳ kế toán', 7);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || typeof body.is_closed !== 'boolean') throw new Error('Kỳ kế toán không hợp lệ');
        if (body.is_closed) {
          const drafts = await client.query("select count(*)::int as count from business_vouchers where user_id = $1 and status = 'draft' and to_char(voucher_date, 'YYYY-MM') = $2", [user.id, key]);
          if (drafts.rows[0].count) throw new Error('Còn chứng từ nháp trong kỳ; hãy xử lý trước khi khóa sổ');
        }
        const saved = await client.query(`insert into financial_periods
          (user_id, period_type, period_key, is_closed, closed_at) values ($1,'month',$2,$3,case when $3 then now() else null end)
          on conflict (user_id, period_type, period_key) do update
          set is_closed = excluded.is_closed, closed_at = excluded.closed_at, updated_at = now() returning period_key, is_closed`,
          [user.id, key, body.is_closed]);
        await client.query(`insert into audit_logs (user_id, action, entity_type, detail)
          values ($1,$2,'financial_period',jsonb_build_object('period_key',$3))`,
          [user.id, body.is_closed ? 'close' : 'reopen', key]);
        return saved.rows[0];
      }
      if (body.action === 'counterparty') {
        const kind = required(body.kind, 'Loại đối tượng', 20);
        if (!['customer', 'supplier', 'both'].includes(kind)) throw new Error('Loại đối tượng không hợp lệ');
        const saved = await client.query(`insert into business_counterparties
          (user_id, name, kind, tax_code, address, phone) values ($1,$2,$3,$4,$5,$6) returning *`,
          [user.id, required(body.name, 'Tên đối tượng'), kind, optional(body.tax_code, 30), optional(body.address, 500), optional(body.phone, 30)]);
        return saved.rows[0];
      }
      if (body.action === 'voucher') {
        const type = required(body.voucher_type, 'Loại chứng từ', 20);
        if (!['receipt', 'payment', 'purchase', 'sale', 'general'].includes(type)) throw new Error('Loại chứng từ không hợp lệ');
        if (!Array.isArray(body.lines) || body.lines.length < 2 || body.lines.length > 50) throw new Error('Cần ít nhất hai dòng bút toán');
        if (body.counterparty_id) {
          const found = await client.query('select 1 from business_counterparties where id = $1 and user_id = $2', [body.counterparty_id, user.id]);
          if (!found.rowCount) throw new Error('Đối tượng không thuộc doanh nghiệp');
        }
        let debit = 0, credit = 0;
        const lines = [];
        let needsCounterparty = false;
        for (const line of body.lines) {
          const amount = Number(line.amount);
          if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Số tiền phải là số nguyên VND dương');
          if (!['debit', 'credit'].includes(line.dc)) throw new Error('Bên Nợ/Có không hợp lệ');
          const account = await client.query('select id, code from chart_of_accounts where id = $1 and user_id = $2 and is_active and deleted_at is null', [line.account_id, user.id]);
          if (!account.rowCount) throw new Error('Tài khoản kế toán không hợp lệ');
          if (['131', '331'].includes(account.rows[0].code)) needsCounterparty = true;
          if (line.dc === 'debit') debit += amount; else credit += amount;
          lines.push({ account_id: line.account_id, dc: line.dc, amount, description: optional(line.description, 500) });
        }
        if (debit !== credit || debit <= 0) throw new Error('Tổng Nợ phải bằng tổng Có');
        if (needsCounterparty && !body.counterparty_id) throw new Error('Cần chọn khách hàng hoặc nhà cung cấp khi dùng TK 131/331');
        const voucher = await client.query(`insert into business_vouchers
          (user_id, voucher_no, voucher_date, voucher_type, description, counterparty_id, reference_no)
          values ($1,$2,$3,$4,$5,$6,$7) returning *`,
          [user.id, required(body.voucher_no, 'Số chứng từ', 50), date(body.voucher_date), type,
            required(body.description, 'Diễn giải', 1000), body.counterparty_id || null, optional(body.reference_no, 100)]);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          await client.query(`insert into business_voucher_lines
            (user_id, voucher_id, line_no, account_id, dc, amount, description)
            values ($1,$2,$3,$4,$5,$6,$7)`,
            [user.id, voucher.rows[0].id, i + 1, line.account_id, line.dc, line.amount, line.description]);
        }
        return voucher.rows[0];
      }
      if (body.action === 'post') {
        const posted = await client.query('select post_business_voucher($1::uuid) as id', [required(body.id, 'Chứng từ', 36)]);
        return posted.rows[0];
      }
      if (body.action === 'delete_draft') {
        const id = required(body.id, 'Chứng từ', 36);
        const removed = await client.query("delete from business_vouchers where id = $1 and user_id = $2 and status = 'draft' returning voucher_no", [id, user.id]);
        if (!removed.rowCount) throw new Error('Không tìm thấy chứng từ nháp');
        await client.query(`insert into audit_logs (user_id, action, entity_type, entity_id, detail)
          values ($1,'delete','business_voucher',$2,jsonb_build_object('voucher_no',$3))`,
          [user.id, id, removed.rows[0].voucher_no]);
        return { id };
      }
      throw new Error('Thao tác không hợp lệ');
    });
    return NextResponse.json({ data: result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 400 });
  }
}
