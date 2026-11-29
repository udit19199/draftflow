import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';

const COOKIE_NAME = 'draftflow_uid';
const DEFAULT_USER_ID = 'alice';
const COOKIE_MAX_AGE_SECONDS = 604800;

function getSessionSecret(): string {
  return process.env.SESSION_SECRET ?? 'draftflow-dev-session-secret';
}

function signUserId(userId: string): string {
  const sig = createHmac('sha256', getSessionSecret()).update(userId).digest('base64url');
  return `${userId}.${sig}`;
}

function verifySignedUserId(token: string): string | null {
  const dotIndex = token.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === token.length - 1) {
    return null;
  }

  const userId = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  const expectedSig = createHmac('sha256', getSessionSecret()).update(userId).digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return userId;
}

function isSecureRequest(c: Context): boolean {
  const forwardedProto = c.req.header('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return c.req.url.startsWith('https:');
}

export function getCurrentUserId(c: Context): string {
  const raw = getCookie(c, COOKIE_NAME);
  if (!raw) {
    return DEFAULT_USER_ID;
  }
  return verifySignedUserId(raw) ?? DEFAULT_USER_ID;
}

export function setUserCookie(c: Context, userId: string): void {
  setCookie(c, COOKIE_NAME, signUserId(userId), {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE_SECONDS,
    secure: isSecureRequest(c),
  });
}
