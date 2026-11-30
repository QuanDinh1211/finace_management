import nextEnv from '@next/env';
import pg from 'pg';

nextEnv.loadEnvConfig(process.cwd());

if (process.env.APP_MODE !== 'personal') {
  console.error('APP_MODE phải là personal trong file .env.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('Thiếu DATABASE_URL trong file .env.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  const { rows } = await client.query('select current_database() as name');
  if (rows[0].name !== 'finance_management') {
    throw new Error(`Đang kết nối DB ${rows[0].name}; cần finance_management.`);
  }
  console.log('PostgreSQL đã sẵn sàng: finance_management.');
} catch (error) {
  console.error(`Không kết nối được DB cá nhân: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
