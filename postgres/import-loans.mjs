import { readFile } from 'node:fs/promises';
import pg from 'pg';

const [filePath] = process.argv.slice(2);
if (!filePath) throw new Error('Usage: node postgres/import-loans.mjs <loans_export.json>');

const env = await readFile(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim();
if (!url) throw new Error('DATABASE_URL is missing');
const rows = JSON.parse(await readFile(filePath, 'utf8'));
if (!Array.isArray(rows) || !rows.every(row => row.id && row.user_id && row.name && row.direction && row.principal)) {
  throw new Error('Invalid loans export');
}
if (new Set(rows.map(row => row.user_id)).size !== 1) {
  throw new Error('Export contains multiple users; explicit mapping is required');
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('begin');
  const users = await client.query('select id from app_users');
  if (users.rowCount !== 1) throw new Error('Target database must contain exactly one user');
  const userId = users.rows[0].id;
  let inserted = 0;
  for (const row of rows) {
    const result = await client.query(
      `insert into loans (
        id, user_id, name, direction, counterparty, principal, interest_rate,
        rate_period, start_date, maturity_date, repayment_method, payment_interval,
        status, note, deleted_at, created_at, updated_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      on conflict (id) do nothing`,
      [row.id, userId, row.name, row.direction, row.counterparty, row.principal,
        row.interest_rate, row.rate_period, row.start_date, row.maturity_date,
        row.repayment_method, row.payment_interval, row.status, row.note,
        row.deleted_at, row.created_at, row.updated_at],
    );
    inserted += result.rowCount;
  }
  await client.query('commit');
  console.log(`Imported ${inserted} of ${rows.length} loans; ${rows.length - inserted} already existed.`);
} catch (error) {
  await client.query('rollback');
  throw error;
} finally {
  await client.end();
}
