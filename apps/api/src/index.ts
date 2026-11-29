import { app } from './app';

const port = Number(process.env.PORT ?? 4000);

Bun.serve({
  port,
  fetch: app.fetch,
});
