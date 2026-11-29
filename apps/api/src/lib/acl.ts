import type {
  DocumentDetail,
  DocumentShare,
  DocumentSummary,
  EffectiveRole,
  ProseMirrorDoc,
  User,
} from '@draftflow/shared';
import { extractPlainText } from '@draftflow/shared';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db';
import { documentShares, documents, users } from '../db/schema';
import type { UserRow } from '../db/schema';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function toUserDto(row: Pick<UserRow, 'id' | 'email' | 'name' | 'avatarColor'>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarColor: row.avatarColor,
  };
}

function buildPreview(content: ProseMirrorDoc): string {
  return extractPlainText(content).replace(/\s+/g, ' ').trim().slice(0, 160);
}

export async function getDocumentWithAccess(
  docId: string,
  userId: string,
): Promise<{ document: DocumentDetail; role: EffectiveRole } | null> {
  if (!isValidUuid(docId)) {
    return null;
  }

  const rows = await db
    .select({
      doc: documents,
      owner: users,
    })
    .from(documents)
    .innerJoin(users, eq(documents.ownerId, users.id))
    .where(eq(documents.id, docId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  const shareRows = await db
    .select({
      share: documentShares,
      user: users,
    })
    .from(documentShares)
    .innerJoin(users, eq(documentShares.userId, users.id))
    .where(eq(documentShares.documentId, docId))
    .orderBy(asc(documentShares.createdAt));

  let role: EffectiveRole | null = null;
  if (row.doc.ownerId === userId) {
    role = 'owner';
  } else {
    const matchingShare = shareRows.find((entry) => entry.share.userId === userId);
    if (matchingShare) {
      role = matchingShare.share.role;
    }
  }

  if (!role) {
    return null;
  }

  const shares: DocumentShare[] = shareRows.map((entry) => ({
    documentId: entry.share.documentId,
    userId: entry.share.userId,
    role: entry.share.role,
    createdAt: entry.share.createdAt.toISOString(),
    user: toUserDto(entry.user),
  }));

  const document: DocumentDetail = {
    id: row.doc.id,
    ownerId: row.doc.ownerId,
    owner: toUserDto(row.owner),
    title: row.doc.title,
    content: row.doc.content,
    version: row.doc.version,
    role,
    previewText: buildPreview(row.doc.content),
    shareCount: shares.length,
    shares,
    createdAt: row.doc.createdAt.toISOString(),
    updatedAt: row.doc.updatedAt.toISOString(),
  };

  return { document, role };
}

interface CandidateDocument {
  id: string;
  ownerId: string;
  owner: User;
  title: string;
  content: ProseMirrorDoc;
  version: number;
  role: EffectiveRole;
  createdAt: Date;
  updatedAt: Date;
}

export async function listAccessibleDocuments(
  userId: string,
  scope: 'all' | 'owned' | 'shared',
  query?: string,
): Promise<DocumentSummary[]> {
  const byId = new Map<string, CandidateDocument>();

  if (scope === 'all' || scope === 'owned') {
    const ownedRows = await db
      .select({
        doc: documents,
        owner: users,
      })
      .from(documents)
      .innerJoin(users, eq(documents.ownerId, users.id))
      .where(eq(documents.ownerId, userId));

    for (const row of ownedRows) {
      byId.set(row.doc.id, {
        id: row.doc.id,
        ownerId: row.doc.ownerId,
        owner: toUserDto(row.owner),
        title: row.doc.title,
        content: row.doc.content,
        version: row.doc.version,
        role: 'owner',
        createdAt: row.doc.createdAt,
        updatedAt: row.doc.updatedAt,
      });
    }
  }

  if (scope === 'all' || scope === 'shared') {
    const sharedRows = await db
      .select({
        doc: documents,
        owner: users,
        shareRole: documentShares.role,
      })
      .from(documentShares)
      .innerJoin(documents, eq(documentShares.documentId, documents.id))
      .innerJoin(users, eq(documents.ownerId, users.id))
      .where(eq(documentShares.userId, userId));

    for (const row of sharedRows) {
      if (byId.has(row.doc.id)) {
        continue;
      }
      byId.set(row.doc.id, {
        id: row.doc.id,
        ownerId: row.doc.ownerId,
        owner: toUserDto(row.owner),
        title: row.doc.title,
        content: row.doc.content,
        version: row.doc.version,
        role: row.shareRole,
        createdAt: row.doc.createdAt,
        updatedAt: row.doc.updatedAt,
      });
    }
  }

  let items = Array.from(byId.values());

  const trimmedQuery = query?.trim().toLowerCase() ?? '';
  if (trimmedQuery.length > 0) {
    items = items.filter((item) => {
      if (item.title.toLowerCase().includes(trimmedQuery)) {
        return true;
      }
      return extractPlainText(item.content).toLowerCase().includes(trimmedQuery);
    });
  }

  items.sort((a, b) => {
    const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return a.id.localeCompare(b.id);
  });

  if (items.length === 0) {
    return [];
  }

  const docIds = items.map((item) => item.id);
  const shareCountRows = await db
    .select({
      documentId: documentShares.documentId,
      count: sql<number>`count(*)::int`,
    })
    .from(documentShares)
    .where(inArray(documentShares.documentId, docIds))
    .groupBy(documentShares.documentId);

  const shareCountMap = new Map<string, number>();
  for (const row of shareCountRows) {
    shareCountMap.set(row.documentId, row.count);
  }

  return items.map((item) => ({
    id: item.id,
    ownerId: item.ownerId,
    owner: item.owner,
    title: item.title,
    version: item.version,
    role: item.role,
    previewText: buildPreview(item.content),
    shareCount: shareCountMap.get(item.id) ?? 0,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));
}
