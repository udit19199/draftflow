import type { ProseMirrorDoc } from '@draftflow/shared';
import {
  createDocumentSchema,
  createEmptyDoc,
  prosemirrorToMarkdown,
  updateDocumentSchema,
  validateProseMirrorDoc,
} from '@draftflow/shared';
import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../db';
import { documents } from '../db/schema';
import { getDocumentWithAccess, listAccessibleDocuments } from '../lib/acl';
import { getCurrentUserId } from '../lib/auth';
import { importUploadedFile } from '../lib/import';

export const documentRoutes = new Hono();

function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return slug.length > 0 ? slug : 'document';
}

documentRoutes.get('/documents', async (c) => {
  const userId = getCurrentUserId(c);
  const rawScope = c.req.query('scope') ?? 'all';
  if (rawScope !== 'all' && rawScope !== 'owned' && rawScope !== 'shared') {
    return c.json({ error: 'Invalid scope. Expected "all", "owned", or "shared".' }, 400);
  }

  const query = c.req.query('q');
  const list = await listAccessibleDocuments(userId, rawScope, query);
  return c.json({ documents: list });
});

documentRoutes.post('/documents', async (c) => {
  const userId = getCurrentUserId(c);

  let body: unknown = {};
  const rawText = await c.req.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return c.json({ error: 'Invalid JSON request body.' }, 400);
    }
  }

  const parsed = createDocumentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid document payload.' }, 400);
  }

  const title = parsed.data.title?.trim() || 'Untitled document';
  const validation = validateProseMirrorDoc(parsed.data.content ?? createEmptyDoc());
  if (!validation.ok) {
    return c.json({ error: validation.error }, 400);
  }
  const content = validation.doc;

  const insertedRows = await db
    .insert(documents)
    .values({
      ownerId: userId,
      title,
      content,
      version: 1,
    })
    .returning({ id: documents.id });

  const inserted = insertedRows[0];
  if (!inserted) {
    return c.json({ error: 'Failed to create document.' }, 500);
  }

  const access = await getDocumentWithAccess(inserted.id, userId);
  if (!access) {
    return c.json({ error: 'Failed to load created document.' }, 500);
  }

  return c.json({ document: access.document }, 201);
});

documentRoutes.post('/documents/import', async (c) => {
  const userId = getCurrentUserId(c);

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: 'Expected multipart/form-data payload.' }, 400);
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return c.json({ error: 'A file upload is required.' }, 400);
  }

  const rawMode = formData.get('mode');
  const mode = typeof rawMode === 'string' && rawMode.length > 0 ? rawMode : 'create';
  if (mode !== 'create' && mode !== 'append') {
    return c.json({ error: 'Invalid import mode. Expected "create" or "append".' }, 400);
  }

  if (mode === 'append') {
    const rawTargetId = formData.get('targetDocumentId');
    if (typeof rawTargetId !== 'string' || rawTargetId.trim().length === 0) {
      return c.json({ error: 'targetDocumentId is required when mode is "append".' }, 400);
    }
    const targetDocumentId = rawTargetId.trim();

    const existing = await getDocumentWithAccess(targetDocumentId, userId);
    if (!existing) {
      return c.json({ error: 'Document not found.' }, 404);
    }
    if (existing.role === 'viewer') {
      return c.json({ error: 'You do not have permission to edit this document.' }, 403);
    }

    const rawVersion = formData.get('version');
    let parsedVersion: number | undefined;
    if (typeof rawVersion === 'string' && rawVersion.trim().length > 0) {
      if (!/^\d+$/.test(rawVersion.trim())) {
        return c.json({ error: 'version must be a positive integer.' }, 400);
      }
      parsedVersion = Number(rawVersion.trim());
      if (!Number.isSafeInteger(parsedVersion) || parsedVersion < 1) {
        return c.json({ error: 'version must be a positive integer.' }, 400);
      }
      if (parsedVersion !== existing.document.version) {
        return c.json(
          {
            error: 'Document was updated in another session.',
            current: existing.document,
          },
          409,
        );
      }
    }

    const imported = await importUploadedFile(fileEntry);
    const mergedContent: ProseMirrorDoc = {
      type: 'doc',
      content: [...existing.document.content.content, ...imported.content.content],
    };

    const validation = validateProseMirrorDoc(mergedContent);
    if (!validation.ok) {
      return c.json({ error: validation.error }, 400);
    }
    const validatedMergedContent = validation.doc;

    const expectedVersion = parsedVersion ?? existing.document.version;
    const updatedRows = await db
      .update(documents)
      .set({
        content: validatedMergedContent,
        version: sql`${documents.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(documents.id, targetDocumentId), eq(documents.version, expectedVersion)))
      .returning({ id: documents.id });

    if (updatedRows.length === 0) {
      const latest = await getDocumentWithAccess(targetDocumentId, userId);
      return c.json(
        {
          error: 'Document was updated in another session.',
          current: latest?.document ?? null,
        },
        409,
      );
    }

    const updatedAccess = await getDocumentWithAccess(targetDocumentId, userId);
    if (!updatedAccess) {
      return c.json({ error: 'Document not found.' }, 404);
    }

    return c.json({ document: updatedAccess.document, warnings: imported.warnings }, 200);
  }

  const imported = await importUploadedFile(fileEntry);
  const rawTitle = formData.get('title');
  let title = imported.title;
  if (typeof rawTitle === 'string') {
    const trimmedTitle = rawTitle.trim();
    if (trimmedTitle.length === 0) {
      return c.json({ error: 'Title must not be empty.' }, 400);
    }
    if (trimmedTitle.length > 200) {
      return c.json({ error: 'Title must be 200 characters or fewer.' }, 400);
    }
    title = trimmedTitle;
  }

  const insertedRows = await db
    .insert(documents)
    .values({
      ownerId: userId,
      title,
      content: imported.content,
      version: 1,
    })
    .returning({ id: documents.id });

  const inserted = insertedRows[0];
  if (!inserted) {
    return c.json({ error: 'Failed to create imported document.' }, 500);
  }

  const access = await getDocumentWithAccess(inserted.id, userId);
  if (!access) {
    return c.json({ error: 'Failed to load imported document.' }, 500);
  }

  return c.json({ document: access.document, warnings: imported.warnings }, 201);
});

documentRoutes.get('/documents/:id', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  return c.json({ document: access.document });
});

documentRoutes.put('/documents/:id', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (access.role === 'viewer') {
    return c.json({ error: 'You do not have permission to edit this document.' }, 403);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = updateDocumentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid document update.' }, 400);
  }

  const nextTitle =
    parsed.data.title !== undefined
      ? parsed.data.title.trim() || 'Untitled document'
      : access.document.title;
  const validation = validateProseMirrorDoc(
    parsed.data.content !== undefined ? parsed.data.content : access.document.content,
  );
  if (!validation.ok) {
    return c.json({ error: validation.error }, 400);
  }
  const nextContent = validation.doc;

  const updatedRows = await db
    .update(documents)
    .set({
      title: nextTitle,
      content: nextContent,
      version: sql`${documents.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(documents.id, docId), eq(documents.version, parsed.data.version)))
    .returning({ id: documents.id });

  if (updatedRows.length === 0) {
    const latest = await getDocumentWithAccess(docId, userId);
    return c.json(
      {
        error: 'Document was updated in another session.',
        current: latest?.document ?? null,
      },
      409,
    );
  }

  const updatedAccess = await getDocumentWithAccess(docId, userId);
  if (!updatedAccess) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  return c.json({ document: updatedAccess.document }, 200);
});

documentRoutes.delete('/documents/:id', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (access.role !== 'owner') {
    return c.json({ error: 'Only the document owner can delete this document.' }, 403);
  }

  await db.delete(documents).where(eq(documents.id, docId));
  return c.body(null, 204);
});

documentRoutes.get('/documents/:id/export', async (c) => {
  const userId = getCurrentUserId(c);
  const docId = c.req.param('id');
  const format = c.req.query('format') ?? 'md';
  if (format !== 'md') {
    return c.json({ error: 'Unsupported export format. Supported formats: md.' }, 400);
  }

  const access = await getDocumentWithAccess(docId, userId);
  if (!access) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  const markdown = prosemirrorToMarkdown(access.document.content, access.document.title);
  const filename = `${slugifyFilename(access.document.title)}.md`;

  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
});
