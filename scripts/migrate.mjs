import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@127.0.0.1:5433/ecom';

const pool = new pg.Pool({ connectionString });
try {
  await migrate(drizzle(pool), {
    migrationsFolder: path.join(root, 'drizzle'),
  });
  console.log('Migrations applied.');
} finally {
  await pool.end();
}
