import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 5434;
const database = 'ecom_test';
const connectionString = `postgresql://ecom:ecom@127.0.0.1:${port}/${database}`;
const databaseDir = path.join(root, '.data', 'test-pg');

export default async function setup() {
  const server = new EmbeddedPostgres({
    databaseDir,
    user: 'ecom',
    password: 'ecom',
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
  });

  if (!fs.existsSync(databaseDir)) {
    await server.initialise();
  }
  await server.start();

  // Fresh database every run for deterministic tenant tests.
  const admin = new pg.Client({
    connectionString: `postgresql://ecom:ecom@127.0.0.1:${port}/postgres`,
  });
  await admin.connect();
  try {
    await admin.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [database],
    );
    await admin.query(`DROP DATABASE IF EXISTS ${database}`);
    await admin.query(`CREATE DATABASE ${database}`);
  } finally {
    await admin.end();
  }

  const pool = new pg.Pool({ connectionString });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.join(root, 'drizzle') });
  } finally {
    await pool.end();
  }

  return async () => {
    await server.stop();
  };
}
