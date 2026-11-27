import pg from 'pg';

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.DATABASE_URL;
if (!sourceUrl || !targetUrl) {
  throw new Error('Set SOURCE_DATABASE_URL and DATABASE_URL before importing.');
}

const source = new pg.Client({ connectionString: sourceUrl });
const target = new pg.Client({ connectionString: targetUrl });
const tables = [
  'user_settings', 'financial_accounts', 'transaction_categories', 'chart_of_accounts',
  'transactions', 'journal_entries', 'journal_lines', 'assets', 'asset_valuations',
  'loans', 'loan_payments', 'investments', 'investment_transactions', 'budgets',
  'budget_items', 'financial_goals', 'goal_contributions', 'documents',
  'recurring_transactions', 'financial_periods', 'audit_logs', 'reconciliation_records',
  'loan_disbursements',
];

function quote(name) {
  if (!/^[a-z_]+$/.test(name)) throw new Error('Invalid identifier');
  return `"${name}"`;
}

try {
  await source.connect();
  await target.connect();
  const users = await source.query('select id, email, encrypted_password, created_at from auth.users where email is not null');
  await target.query('begin');
  for (const user of users.rows) {
    if (!user.encrypted_password) throw new Error(`User ${user.email} has no password hash. Password reset is required.`);
    await target.query(
      'insert into app_users(id, email, password_hash, created_at) values ($1,$2,$3,$4) on conflict (id) do nothing',
      [user.id, user.email, user.encrypted_password, user.created_at],
    );
  }
  console.log(`Users: ${users.rowCount}`);

  const deferred = [];

  for (const table of tables) {
    const exists = await source.query('select to_regclass($1) as name', [`public.${table}`]);
    if (!exists.rows[0].name) { console.log(`${table}: source table absent, skipped`); continue; }
    const columns = await target.query(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
      [table],
    );
    const names = columns.rows.map(row => row.column_name);
    if (!names.length) throw new Error(`Target table missing: ${table}`);
    let offset = 0;
    for (;;) {
      const page = await source.query(`select * from public.${quote(table)} order by id limit 500 offset $1`, [offset]);
      if (!page.rows.length) break;
      for (const row of page.rows) {
        const reference = table === 'transactions' ? 'reversed_by_txn' : table === 'journal_entries' ? 'reversed_by_entry' : null;
        if (reference && row[reference]) deferred.push({ table, id: row.id, reference, value: row[reference] });
        const fields = names.filter(name => Object.hasOwn(row, name) && name !== reference);
        await target.query(
          `insert into public.${quote(table)} (${fields.map(quote).join(',')}) values (${fields.map((_, index) => `$${index + 1}`).join(',')}) on conflict do nothing`,
          fields.map(name => row[name]),
        );
      }
      offset += page.rows.length;
    }
    console.log(`${table}: ${offset}`);
  }
  for (const item of deferred) {
    await target.query(`update public.${quote(item.table)} set ${quote(item.reference)} = $1 where id = $2`, [item.value, item.id]);
  }
  await target.query('commit');
  console.log('Database rows imported. Document file bytes require a separate storage export.');
} catch (error) {
  try { await target.query('rollback'); } catch {}
  throw error;
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
