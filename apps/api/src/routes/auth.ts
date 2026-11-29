import { switchUserSchema } from '@draftflow/shared';
import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../db';
import { users } from '../db/schema';
import { toUserDto } from '../lib/acl';
import { getCurrentUserId, setUserCookie } from '../lib/auth';

export const authRoutes = new Hono();

authRoutes.get('/users', async (c) => {
  const rows = await db.select().from(users).orderBy(asc(users.id));
  const userDtos = rows.map(toUserDto);
  const currentUserId = getCurrentUserId(c);
  const currentUser =
    userDtos.find((u) => u.id === currentUserId) ??
    userDtos.find((u) => u.id === 'alice') ??
    userDtos[0] ??
    null;

  return c.json({ users: userDtos, currentUser });
});

authRoutes.post('/auth/switch', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = switchUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request payload.' }, 400);
  }

  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, parsed.data.userId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    return c.json({ error: 'User not found.' }, 404);
  }

  setUserCookie(c, target.id);
  return c.json({ currentUser: toUserDto(target) });
});
