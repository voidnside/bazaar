import path from 'node:path';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

// Playwright runs from the project root.
const root = process.cwd();
const ADMIN_URL = 'postgresql://ecom:ecom@127.0.0.1:5433/postgres';
const E2E_URL = 'postgresql://ecom:ecom@127.0.0.1:5433/ecom_e2e';

/** Fresh e2e database with the latest migrations on every run. */
export default async function globalSetup() {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  try {
    await admin.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      ['ecom_e2e'],
    );
    await admin.query('DROP DATABASE IF EXISTS ecom_e2e');
    await admin.query('CREATE DATABASE ecom_e2e');
  } finally {
    await admin.end();
  }

  const pool = new pg.Pool({ connectionString: E2E_URL });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.join(root, 'drizzle') });
  } finally {
    await pool.end();
  }

  console.log('[e2e] fresh ecom_e2e database ready');
}
