import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@127.0.0.1:5433/ecom';

// Reuse the pool across Next.js hot reloads.
const globalForDb = globalThis as unknown as {
  __ecomPool?: Pool;
  __ecomDb?: ReturnType<typeof createDb>;
};

function createDb() {
  const pool = new Pool({ connectionString, max: 10 });
  return drizzle(pool, { schema });
}

export const db = globalForDb.__ecomDb ?? createDb();
globalForDb.__ecomDb = db;

export type Database = typeof db;
