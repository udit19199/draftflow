'use client';

import type { DocumentDetail, DocumentSummary, User } from '@draftflow/shared';
import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Input } from '@ui-sdk/react/input';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureAgentBridge } from '@/lib/agent-bridge';
import { api, ApiError, type DocumentScope } from '@/lib/api';
import { AccountSwitcher } from './AccountSwitcher';
import { ImportDialog } from './ImportDialog';

const SCOPE_TABS: readonly { value: DocumentScope; label: string }[] = [
  { value: 'all', label: 'All documents' },
  { value: 'owned', label: 'Owned by me' },
  { value: 'shared', label: 'Shared with me' },
];

function isDocumentScope(value: unknown): value is DocumentScope {
  return value === 'all' || value === 'owned' || value === 'shared';
}

function formatRelativeTime(isoString: string): string {
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return '';
  }
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 45) {
    return 'Just now';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function formatCollaborators(count: number): string {
  if (count <= 0) {
    return 'Private';
  }
  return count === 1 ? '1 collaborator' : `${count} collaborators`;
}

function renderRoleBadge(doc: DocumentSummary) {
  if (doc.role === 'owner') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#EDF2FA] px-2.5 py-0.5 text-[11px] font-medium text-[#1A73E8]">
        Owner
      </span>
    );
  }
  if (doc.role === 'editor') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
        Shared by {doc.owner.name} · Editor
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
      Shared by {doc.owner.name} · Viewer
    </span>
  );
}

export function WorkspaceHome() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [switchingUser, setSwitchingUser] = useState(false);

  const [scope, setScope] = useState<DocumentScope>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<DocumentSummary | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const fetchCounterRef = useRef(0);

  useEffect(() => {
    ensureAgentBridge();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadDocuments = useCallback(async (nextScope: DocumentScope, nextQuery: string) => {
    const requestId = ++fetchCounterRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await api.listDocuments({ scope: nextScope, q: nextQuery });
      if (requestId === fetchCounterRef.current) {
        setDocuments(list);
      }
    } catch (err) {
      if (requestId === fetchCounterRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load documents.');
      }
    } finally {
      if (requestId === fetchCounterRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initUsers() {
      try {
        const result = await api.getUsers();
        if (!cancelled) {
          setUsers(result.users);
          setCurrentUser(result.currentUser);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load demo accounts.');
        }
      }
    }
    void initUsers();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void loadDocuments(scope, debouncedQuery);
  }, [scope, debouncedQuery, loadDocuments]);

  const handleSwitchUser = async (userId: string) => {
    setSwitchingUser(true);
    setError(null);
    try {
      const result = await api.switchUser(userId);
      setCurrentUser(result.currentUser);
      await loadDocuments(scope, debouncedQuery);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch demo account.');
    } finally {
      setSwitchingUser(false);
    }
  };

  const handleCreateBlank = async () => {
    if (creating) {
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.createDocument({ title: 'Untitled document' });
      router.push(`/docs/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create document.');
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    const doc = deleteCandidate;
    if (!doc || deletingId) {
      return;
    }

    setDeleteCandidate(null);
    setDeletingId(doc.id);
    setError(null);
    try {
      await api.deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to delete document.';
      setError(message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleImported = (doc: DocumentDetail, warnings: string[]) => {
    setImportOpen(false);
    if (warnings.length > 0 && typeof window !== 'undefined') {
      window.sessionStorage.setItem(
        `draftflow:import-warnings:${doc.id}`,
        JSON.stringify(warnings),
      );
    }
    router.push(`/docs/${doc.id}`);
  };

  const renderDocumentList = () => {
    if (error) {
      return (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <Button
            type="button"
            onClick={() => void loadDocuments(scope, debouncedQuery)}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Retry
          </Button>
        </div>
      );
    }

    if (loading) {
      return (
        <div
          aria-busy="true"
          aria-label="Loading documents"
          className="overflow-hidden rounded-xl border border-[#DADCE0] bg-white"
        >
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center gap-4 border-b border-[#DADCE0] px-4 py-3.5 last:border-b-0"
            >
              <div className="h-8 w-8 animate-pulse rounded-lg bg-[#F1F3F4]" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-48 animate-pulse rounded bg-[#F1F3F4]" />
                <div className="h-3 w-72 max-w-full animate-pulse rounded bg-[#F1F3F4]" />
              </div>
              <div className="hidden h-5 w-28 animate-pulse rounded-full bg-[#F1F3F4] md:block" />
              <div className="h-4 w-16 animate-pulse rounded bg-[#F1F3F4]" />
            </div>
          ))}
        </div>
      );
    }

    if (documents.length === 0) {
      const emptyTitle = debouncedQuery
        ? `No documents match "${debouncedQuery}"`
        : scope === 'shared'
          ? 'No documents shared with you yet'
          : scope === 'owned'
            ? 'You have not created any documents yet'
            : 'No documents in this workspace yet';
      const emptyHint = debouncedQuery
        ? 'Try a different search term or clear the filter.'
        : 'Start a blank document or import a .md, .txt, or .docx file above.';

      return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DADCE0] bg-white px-6 py-12 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#EDF2FA] text-[#1A73E8]">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V7l-5-5z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 2v5h5M9 13h6M9 17h4" />
            </svg>
          </div>
          <p className="text-sm font-medium text-[#1F1F1F]">{emptyTitle}</p>
          <p className="mt-1 text-xs text-[#5F6368]">{emptyHint}</p>
        </div>
      );
    }

    return (
      <div className="overflow-hidden rounded-xl border border-[#DADCE0] bg-white">
        <div className="hidden grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] items-center gap-4 border-b border-[#DADCE0] bg-[#F8F9FA] px-4 py-2.5 text-xs font-medium text-[#5F6368] md:grid">
          <span>Document</span>
          <span className="w-52">Access</span>
          <span className="w-28">Sharing</span>
          <span className="w-24 text-right">Updated</span>
          <span className="w-16 text-right">Actions</span>
        </div>
        <ul className="divide-y divide-[#DADCE0]" data-testid="document-list">
          {documents.map((doc) => {
            const isDeleting = deletingId === doc.id;
            return (
              <li
                key={doc.id}
                data-testid={`doc-row-${doc.id}`}
                className="grid grid-cols-1 items-center gap-3 px-4 py-3 transition-colors hover:bg-[#F8FAFD] md:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] md:gap-4"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EDF2FA] text-[#1A73E8]"
                    aria-hidden="true"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm0 2.5L17.5 8H14V4.5zM8 12h8v1.5H8V12zm0 3.5h8V17H8v-1.5zm0 3.5h5v1.5H8V19z" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/docs/${doc.id}`}
                      className="block truncate text-[14px] font-medium text-[#1F1F1F] no-underline hover:text-[#1A73E8] hover:underline"
                    >
                      {doc.title || 'Untitled document'}
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 md:w-52">
                  {renderRoleBadge(doc)}
                </div>

                <div className="text-xs text-[#5F6368] md:w-28">
                  {formatCollaborators(doc.shareCount)}
                </div>

                <div className="text-xs text-[#5F6368] md:w-24 md:text-right">
                  {formatRelativeTime(doc.updatedAt)}
                </div>

                <div className="flex justify-end md:w-16">
                  {doc.role === 'owner' ? (
                    <Button
                      type="button"
                      disabled={isDeleting}
                      aria-label={`Delete ${doc.title || 'Untitled document'}`}
                      data-testid={`delete-doc-${doc.id}`}
                      onClick={() => setDeleteCandidate(doc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border-0 bg-transparent text-[#5F6368] shadow-none transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">{isDeleting ? 'Deleting' : 'Delete'}</span>
                    </Button>
                  ) : (
                    <span className="text-xs text-[#9AA0A6]" aria-hidden="true">
                      —
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F9FBFD] text-[#1F1F1F]">
      <header className="sticky top-0 z-30 border-b border-[#DADCE0] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 no-underline">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1A73E8] text-white shadow-xs"
              aria-hidden="true"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm0 2.5L17.5 8H14V4.5zM8 12h8v1.6H8V12zm0 3.4h8V17H8v-1.6zm0 3.4h5v1.6H8v-1.6z" />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight text-[#1F1F1F]">
              DraftFlow
            </span>
          </Link>

          <div className="relative flex-1 max-w-xl">
            <svg
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6368]"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
                clipRule="evenodd"
              />
            </svg>
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search documents"
              aria-label="Search documents"
              data-testid="search-documents-input"
              className="h-10 w-full rounded-full border border-transparent bg-[#F1F3F4] pl-10 pr-4 text-sm text-[#1F1F1F] placeholder:text-[#5F6368] transition-colors focus:border-[#1A73E8] focus:bg-white focus:outline-none"
            />
          </div>

          <AccountSwitcher
            currentUser={currentUser}
            users={users}
            switching={switchingUser}
            onSwitch={handleSwitchUser}
          />
        </div>
      </header>

      <section className="border-b border-[#DADCE0] bg-[#F1F3F4]">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <h2 className="mb-4 text-sm font-medium text-[#444746]">
            Start a new document
          </h2>
          <div className="flex flex-wrap gap-5">
            <button
              type="button"
              data-testid="new-doc-btn"
              disabled={creating}
              onClick={() => void handleCreateBlank()}
              className="group flex w-44 flex-col text-left focus-visible:outline-none disabled:opacity-60"
            >
              <span className="flex h-36 w-full items-center justify-center rounded-xl border border-[#DADCE0] bg-white shadow-2xs transition-all group-hover:border-[#1A73E8] group-hover:shadow-sm group-focus-visible:ring-2 group-focus-visible:ring-[#1A73E8]">
                <svg className="h-11 w-11" viewBox="0 0 36 36" aria-hidden="true">
                  <path fill="#34A853" d="M16 16v14h4V20z" />
                  <path fill="#4285F4" d="M30 16H20l-4 4h14z" />
                  <path fill="#FBBC05" d="M6 16v4h10l4-4z" />
                  <path fill="#EA4335" d="M20 6h-4v10h4z" />
                </svg>
              </span>
              <span className="mt-2 text-[13px] font-medium text-[#1F1F1F]">
                {creating ? 'Creating...' : 'Blank document'}
              </span>
            </button>

            <button
              type="button"
              data-testid="open-import-btn"
              onClick={() => setImportOpen(true)}
              className="group flex w-52 flex-col text-left focus-visible:outline-none"
            >
              <span className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-[#DADCE0] bg-white px-4 text-center shadow-2xs transition-all group-hover:border-[#1A73E8] group-hover:shadow-sm group-focus-visible:ring-2 group-focus-visible:ring-[#1A73E8]">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDF2FA] text-[#1A73E8]">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                  </svg>
                </span>
                <span className="text-xs font-medium text-[#1A73E8]">
                  Upload &amp; convert
                </span>
              </span>
              <span className="mt-2 text-[13px] font-medium text-[#1F1F1F]">
                Import file
              </span>
              <span className="text-[11px] text-[#5F6368]">
                .md, .txt, .docx (max 5 MB)
              </span>
            </button>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Tabs
          value={scope}
          onValueChange={(nextValue) => {
            if (isDocumentScope(nextValue)) {
              setScope(nextValue);
            }
          }}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <TabsList className="inline-flex items-center gap-1 rounded-full border-0 bg-[#EDF2FA] p-1 shadow-none">
              {SCOPE_TABS.map((tab) => {
                const isSelected = scope === tab.value;
                return (
                  <TabsTab
                    key={tab.value}
                    value={tab.value}
                    data-testid={`scope-tab-${tab.value}`}
                    className={`rounded-full border-0 px-3.5 py-1.5 text-xs font-medium shadow-none transition-colors ${
                      isSelected
                        ? 'bg-white text-[#1A73E8]'
                        : 'bg-transparent text-[#444746] hover:text-[#1F1F1F]'
                    }`}
                  >
                    {tab.label}
                  </TabsTab>
                );
              })}
            </TabsList>

          </div>

          {SCOPE_TABS.map((tab) => (
            <TabsPanel key={tab.value} value={tab.value}>
              {renderDocumentList()}
            </TabsPanel>
          ))}
        </Tabs>
      </main>

      <Dialog
        open={deleteCandidate !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteCandidate(null);
          }
        }}
      >
        <DialogBackdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" />
        <DialogContent
          data-testid="delete-confirm-dialog"
          className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-2xl focus:outline-none"
        >
          <DialogTitle className="text-lg font-semibold text-[#1F1F1F]">
            Delete document?
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-6 text-[#5F6368]">
            Permanently delete &ldquo;{deleteCandidate?.title || 'Untitled document'}&rdquo;? This
            action cannot be undone.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2">
            <DialogClose
              data-testid="cancel-delete-btn"
              className="rounded-full border-0 bg-transparent px-4 py-2 text-sm font-medium text-[#1F1F1F] shadow-none transition-colors hover:bg-[#F1F3F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8]"
            >
              Cancel
            </DialogClose>
            <Button
              type="button"
              data-testid="confirm-delete-btn"
              disabled={deletingId !== null}
              onClick={() => void handleConfirmDelete()}
              className="rounded-full border-0 bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-none transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60"
            >
              {deletingId !== null ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        mode="create"
        onImported={handleImported}
      />
    </div>
  );
}
