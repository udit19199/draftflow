import { handle } from 'hono/vercel';
import { app } from '@draftflow/api/app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const inProcessHandler = handle(app);

async function routeHandler(request: Request): Promise<Response> {
  const internalApiUrl = process.env.API_INTERNAL_URL?.replace(/\/+$/, '');
  if (!internalApiUrl) {
    return inProcessHandler(request);
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${internalApiUrl}${incomingUrl.pathname}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  headers.delete('host');

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(targetUrl, init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
}

export const GET = routeHandler;
export const POST = routeHandler;
export const PUT = routeHandler;
export const PATCH = routeHandler;
export const DELETE = routeHandler;
export const OPTIONS = routeHandler;
