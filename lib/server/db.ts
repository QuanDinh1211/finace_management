import 'server-only';
import { Pool, types, type PoolClient } from 'pg';

// pg returns NUMERIC as text by default. The UI treats monetary values as
// numbers, and formatting "20000.00" as raw input digits would produce 2,000,000.
types.setTypeParser(1700, value => {
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) {
    throw new Error('Numeric value is outside the supported range');
  }
  return number;
});

let pool: Pool | undefined;

export function database(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL_POOLED or DATABASE_URL is not configured');
    pool = new Pool({ connectionString, max: 3 });
  }
  return pool;
}

export async function withUser<T>(userId: string, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const result = await action(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
