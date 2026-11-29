import type { DocumentDetail, DocumentShare, DocumentSummary, ProseMirrorDoc, User } from '@draftflow/shared';

export type DocumentScope = 'all' | 'owned' | 'shared';
export type ShareRole = 'editor' | 'viewer';

export interface UsersResponse {
  currentUser: User;
  users: User[];
}

export interface ListDocumentsParams {
  scope?: DocumentScope;
  q?: string;
}

export interface CreateDocumentInput {
  title?: string;
  content?: DocumentDetail['content'];
}

export interface UpdateDocumentInput {
  version: number;
  title?: string;
  content?: ProseMirrorDoc;
}

export interface UpdateDocumentOptions {
  keepalive?: boolean;
}

export type UpdateDocumentResult =
  | { ok: true; document: DocumentDetail }
  | { ok: false; status: number; error: string; current?: DocumentDetail };

export interface ImportFileOptions {
  mode: 'create' | 'append';
  targetDocumentId?: string;
  version?: number;
  title?: string;
}

export interface ImportFileResult {
  document: DocumentDetail;
  warnings: string[];
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (isRecord(payload) && typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}

function unwrapDocument(payload: unknown): DocumentDetail {
  if (isRecord(payload) && isRecord(payload.document)) {
    return payload.document as unknown as DocumentDetail;
  }
  return payload as DocumentDetail;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
  });
  const payload = await readJsonSafe(response);
  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(payload, `Request failed with status ${response.status}`),
      response.status,
    );
  }
  return payload as T;
}

export const api = {
  async getUsers(): Promise<UsersResponse> {
    return requestJson<UsersResponse>('/api/users', {
      method: 'GET',
      cache: 'no-store',
    });
  },

  async switchUser(userId: string): Promise<{ currentUser: User }> {
    return requestJson<{ currentUser: User }>('/api/auth/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
  },

  async listDocuments(params: ListDocumentsParams = {}): Promise<DocumentSummary[]> {
    const query = new URLSearchParams();
    if (params.scope && params.scope !== 'all') {
      query.set('scope', params.scope);
    }
    const trimmed = params.q?.trim();
    if (trimmed) {
      query.set('q', trimmed);
    }
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const payload = await requestJson<unknown>(`/api/documents${suffix}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (Array.isArray(payload)) {
      return payload as DocumentSummary[];
    }
    if (isRecord(payload) && Array.isArray(payload.documents)) {
      return payload.documents as DocumentSummary[];
    }
    return [];
  },

  async createDocument(input: CreateDocumentInput = {}): Promise<DocumentDetail> {
    const payload = await requestJson<unknown>('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    return unwrapDocument(payload);
  },

  async getDocument(documentId: string): Promise<DocumentDetail> {
    const payload = await requestJson<unknown>(
      `/api/documents/${encodeURIComponent(documentId)}`,
      {
        method: 'GET',
        cache: 'no-store',
      },
    );
    return unwrapDocument(payload);
  },

  async updateDocument(
    documentId: string,
    input: UpdateDocumentInput,
    options: UpdateDocumentOptions = {},
  ): Promise<UpdateDocumentResult> {
    const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: options.keepalive,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const payload = await readJsonSafe(response);
    if (response.ok) {
      return { ok: true, document: unwrapDocument(payload) };
    }
    const current =
      isRecord(payload) && isRecord(payload.current)
        ? (payload.current as unknown as DocumentDetail)
        : undefined;
    return {
      ok: false,
      status: response.status,
      error: extractErrorMessage(payload, `Save failed with status ${response.status}`),
      current,
    };
  },

  async deleteDocument(documentId: string): Promise<void> {
    const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      const payload = await readJsonSafe(response);
      throw new ApiError(
        extractErrorMessage(payload, `Delete failed with status ${response.status}`),
        response.status,
      );
    }
  },

  async importFile(file: File, options: ImportFileOptions): Promise<ImportFileResult> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', options.mode);
    if (options.targetDocumentId) {
      formData.append('targetDocumentId', options.targetDocumentId);
    }
    if (options.version !== undefined) {
      formData.append('version', String(options.version));
    }
    if (options.title) {
      formData.append('title', options.title);
    }
    const payload = await requestJson<unknown>('/api/documents/import', {
      method: 'POST',
      body: formData,
    });
    const document = unwrapDocument(payload);
    const warnings =
      isRecord(payload) && Array.isArray(payload.warnings)
        ? payload.warnings.filter((item): item is string => typeof item === 'string')
        : [];
    return { document, warnings };
  },

  exportMarkdownUrl(documentId: string): string {
    return `/api/documents/${encodeURIComponent(documentId)}/export?format=md`;
  },

  async addShare(
    documentId: string,
    userId: string,
    role: ShareRole,
  ): Promise<{ share: DocumentShare }> {
    return requestJson<{ share: DocumentShare }>(
      `/api/documents/${encodeURIComponent(documentId)}/shares`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      },
    );
  },

  async updateShare(
    documentId: string,
    userId: string,
    role: ShareRole,
  ): Promise<{ share: DocumentShare }> {
    return requestJson<{ share: DocumentShare }>(
      `/api/documents/${encodeURIComponent(documentId)}/shares/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      },
    );
  },

  async removeShare(documentId: string, userId: string): Promise<void> {
    const response = await fetch(
      `/api/documents/${encodeURIComponent(documentId)}/shares/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        credentials: 'same-origin',
      },
    );
    if (!response.ok) {
      const payload = await readJsonSafe(response);
      throw new ApiError(
        extractErrorMessage(payload, `Remove share failed with status ${response.status}`),
        response.status,
      );
    }
  },
};
