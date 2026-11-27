import { readFile } from 'node:fs/promises';
import pg from 'pg';

const [filePath] = process.argv.slice(2);
if (!filePath) throw new Error('Usage: node postgres/import-assets.mjs <assets_export.json>');

const env = await readFile(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim();
if (!url) throw new Error('DATABASE_URL is missing');
const rows = JSON.parse(await readFile(filePath, 'utf8'));
if (!Array.isArray(rows) || !rows.every(row => row.id && row.user_id && row.name && row.asset_type)) {
  throw new Error('Invalid assets export');
}
const sourceUsers = new Set(rows.map(row => row.user_id));
if (sourceUsers.size !== 1) throw new Error('Export contains multiple users; explicit mapping is required');

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('begin');
  const users = await client.query('select id from app_users');
  if (users.rowCount !== 1) throw new Error('Target database must contain exactly one user');
  const userId = users.rows[0].id;
  let inserted = 0;
  for (const row of rows) {
    if (row.linked_account_id) {
      const linked = await client.query('select 1 from financial_accounts where id = $1 and user_id = $2', [row.linked_account_id, userId]);
      if (!linked.rowCount) throw new Error(`Linked account is missing for asset ${row.id}`);
    }
    const result = await client.query(
      `insert into assets (
        id, user_id, name, asset_type, purchase_date, purchase_value, current_value,
        linked_account_id, valuation_method, asset_condition, note, deleted_at, created_at, updated_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      on conflict (id) do nothing`,
      [row.id, userId, row.name, row.asset_type, row.purchase_date, row.purchase_value,
        row.current_value, row.linked_account_id, row.valuation_method, row.asset_condition,
        row.note, row.deleted_at, row.created_at, row.updated_at],
    );
    inserted += result.rowCount;
  }
  await client.query('commit');
  console.log(`Imported ${inserted} of ${rows.length} assets; ${rows.length - inserted} already existed.`);
} catch (error) {
  await client.query('rollback');
  throw error;
} finally {
  await client.end();
}
