import type { DocumentShare } from '@draftflow/shared';
import { createShareSchema, updateShareSchema } from '@draftflow/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../db';
import { documentShares, users } from '../db/schema';
import { getDocumentWithAccess, toUserDto } from '../lib/acl';
import { getCurrentUserId } from '../lib/auth';

export const shareRoutes = new Hono();

shareRoutes.get('/documents/:id/shares', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  return c.json({ shares: access.document.shares });
});

shareRoutes.post('/documents/:id/shares', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (access.role !== 'owner') {
    return c.json({ error: 'Only the document owner can manage sharing.' }, 403);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = createShareSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid share payload.' }, 400);
  }

  if (parsed.data.userId === access.document.ownerId) {
    return c.json({ error: 'You cannot share a document with its owner.' }, 400);
  }

  const targetRows = await db
    .select()
    .from(users)
    .where(eq(users.id, parsed.data.userId))
    .limit(1);

  const targetUser = targetRows[0];
  if (!targetUser) {
    return c.json({ error: 'Target user not found.' }, 404);
  }

  const upsertedRows = await db
    .insert(documentShares)
    .values({
      documentId: docId,
      userId: targetUser.id,
      role: parsed.data.role,
    })
    .onConflictDoUpdate({
      target: [documentShares.documentId, documentShares.userId],
      set: { role: parsed.data.role },
    })
    .returning();

  const row = upsertedRows[0];
  if (!row) {
    return c.json({ error: 'Failed to save share.' }, 500);
  }

  const share: DocumentShare = {
    documentId: row.documentId,
    userId: row.userId,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
    user: toUserDto(targetUser),
  };

  return c.json({ share }, 201);
});

shareRoutes.patch('/documents/:id/shares/:userId', async (c) => {
  const currentUserId = getCurrentUserId(c);
  const docId = c.req.param('id');
  const targetUserId = c.req.param('userId');

  const access = await getDocumentWithAccess(docId, currentUserId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (access.role !== 'owner') {
    return c.json({ error: 'Only the document owner can manage sharing.' }, 403);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = updateShareSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid share update.' }, 400);
  }

  const updatedRows = await db
    .update(documentShares)
    .set({ role: parsed.data.role })
    .where(and(eq(documentShares.documentId, docId), eq(documentShares.userId, targetUserId)))
    .returning();

  const row = updatedRows[0];
  if (!row) {
    return c.json({ error: 'Share not found.' }, 404);
  }

  const targetRows = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  const targetUser = targetRows[0];
  if (!targetUser) {
    return c.json({ error: 'Target user not found.' }, 404);
  }

  const share: DocumentShare = {
    documentId: row.documentId,
    userId: row.userId,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
    user: toUserDto(targetUser),
  };

  return c.json({ share }, 200);
});

shareRoutes.delete('/documents/:id/shares/:userId', async (c) => {
  const currentUserId = getCurrentUserId(c);
  const docId = c.req.param('id');
  const targetUserId = c.req.param('userId');

  const access = await getDocumentWithAccess(docId, currentUserId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (access.role !== 'owner') {
    return c.json({ error: 'Only the document owner can manage sharing.' }, 403);
  }

  const deletedRows = await db
    .delete(documentShares)
    .where(and(eq(documentShares.documentId, docId), eq(documentShares.userId, targetUserId)))
    .returning({ userId: documentShares.userId });

  if (deletedRows.length === 0) {
    return c.json({ error: 'Share not found.' }, 404);
  }

  return c.body(null, 204);
});
