import { Hono } from 'hono';
import { ensureInitialized, pgClient } from './db';
import { ImportError } from './lib/import';
import { authRoutes } from './routes/auth';
import { documentRoutes } from './routes/documents';
import { shareRoutes } from './routes/shares';

export const app = new Hono().basePath('/api');

app.use('*', async (_c, next) => {
  await ensureInitialized();
  await next();
});

app.get('/health', async (c) => {
  await pgClient`SELECT 1`;
  return c.json({ ok: true, db: 'connected' });
});

app.route('/', authRoutes);
app.route('/', documentRoutes);
app.route('/', shareRoutes);

app.notFound((c) => c.json({ error: 'Not found.' }, 404));

app.onError((err, c) => {
  if (err instanceof ImportError) {
    return c.json({ error: err.message }, err.status);
  }
  console.error('[api]', err);
  return c.json({ error: 'Internal server error.' }, 500);
});

export default app;
