import { readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.SETUP_DATABASE_URL;
if (!url) throw new Error('SETUP_DATABASE_URL is required');

const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  const existing = await client.query("select to_regclass('public.app_users') as app_users");
  if (!existing.rows[0].app_users) {
    await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  }
  await client.query(await readFile(new URL('./document-files.sql', import.meta.url), 'utf8'));
  const result = await client.query("select count(*)::int as tables from information_schema.tables where table_schema = 'public'");
  console.log(`Schema ready: ${result.rows[0].tables} public tables`);
} finally {
  await client.end().catch(() => {});
}
