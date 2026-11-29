import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { SEED_DOCUMENTS, SEED_SHARES, SEED_USERS } from './seed';

const connectionUrl =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? 'postgres://localhost:5432/draftflow';

export const pgClient = postgres(connectionUrl, {
  max: 10,
  prepare: false,
  idle_timeout: 20,
});

export const db = drizzle(pgClient, { schema });

let initPromise: Promise<void> | null = null;

async function runInitialization(): Promise<void> {
  await pgClient`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await pgClient`
    CREATE TABLE IF NOT EXISTS documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL DEFAULT 'Untitled document',
      content JSONB NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await pgClient`
    CREATE INDEX IF NOT EXISTS documents_owner_updated_idx
    ON documents (owner_id, updated_at)
  `;

  await pgClient`
    CREATE TABLE IF NOT EXISTS document_shares (
      document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (document_id, user_id)
    )
  `;

  await pgClient`
    CREATE INDEX IF NOT EXISTS document_shares_user_doc_idx
    ON document_shares (user_id, document_id)
  `;

  const countRows = await pgClient<{ count: number }[]>`
    SELECT count(*)::int AS count FROM users
  `;
  const userCount = countRows[0]?.count ?? 0;

  if (userCount === 0) {
    await db
      .insert(schema.users)
      .values([...SEED_USERS])
      .onConflictDoNothing();

    await db
      .insert(schema.documents)
      .values([...SEED_DOCUMENTS])
      .onConflictDoNothing();

    await db
      .insert(schema.documentShares)
      .values([...SEED_SHARES])
      .onConflictDoNothing();
  }
}

export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = runInitialization().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
