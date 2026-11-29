import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/draftflow';

export const sql = postgres(databaseUrl, {
  max: 10,
  prepare: false,
  idle_timeout: 20,
});

export const db = drizzle(sql, { schema });
