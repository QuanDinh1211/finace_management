import { readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

const env = await readFile(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim();
if (!url) throw new Error('DATABASE_URL is missing');
const client = new pg.Client({ connectionString: url });
await client.connect();
const token = randomBytes(32).toString('base64url');
const digest = createHash('sha256').update(token).digest('hex');
try {
  const user = await client.query('select id from app_users limit 1');
  if (!user.rows[0]) throw new Error('No user to test');
  await client.query("insert into app_sessions(user_id, token_hash, expires_at) values ($1,$2,now() + interval '1 minute')", [user.rows[0].id, digest]);
  const response = await fetch('http://127.0.0.1:3000/api/data/loans', { headers: { Cookie: `finance_session=${token}` } });
  const body = await response.json();
  if (!response.ok) throw new Error(`API returned ${response.status}: ${body.error}`);
  const row = body.data.find(item => item.principal === 5000000);
  if (!row || typeof row.principal !== 'number') throw new Error('API did not return numeric principal as a number');
  console.log(`API principal type: ${typeof row.principal}; value: ${row.principal}`);
  const loan = await client.query("select id from loans where direction = 'lent' limit 1");
  const account = await client.query("select id from financial_accounts where account_type = 'cash' limit 1");
  if (loan.rows[0] && account.rows[0]) {
    const rpc = await fetch('http://127.0.0.1:3000/api/rpc/record_loan_payment', {
      method: 'POST', headers: { Cookie: `finance_session=${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_loan_id: loan.rows[0].id, p_account_id: account.rows[0].id,
        p_principal: 10000, p_interest: 0, p_date: '2026-11-30', p_payment_id: '00000000-0000-0000-0000-000000000000' }),
    });
    const rpcBody = await rpc.json();
    if (rpc.status !== 400 || !String(rpcBody.error).includes('PAYMENT_ALREADY_POSTED_OR_NOT_FOUND')) {
      throw new Error(`Unexpected loan RPC response: ${rpc.status} ${rpcBody.error}`);
    }
    console.log('Loan RPC reached database and returned the expected validation error.');
  }
} finally {
  await client.query('delete from app_sessions where token_hash = $1', [digest]);
  await client.end();
}
