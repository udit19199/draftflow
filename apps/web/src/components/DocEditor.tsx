'use client';

import type { DocumentDetail, ProseMirrorDoc, User } from '@draftflow/shared';
import LinkExtension from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import UnderlineExtension from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Button } from '@ui-sdk/react/button';
import { AlertTriangle, Eye, FileText, Info, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureAgentBridge } from '../lib/agent-bridge';
import { api } from '../lib/api';
import { AccountSwitcher } from './AccountSwitcher';
import { DocumentHeader, type SaveStatus } from './DocumentHeader';
import { EditorToolbar } from './EditorToolbar';
import { ImportDialog } from './ImportDialog';
import { ShareDialog } from './ShareDialog';

const AUTOSAVE_DEBOUNCE_MS = 900;

export interface DocEditorProps {
  documentId: string;
}

export function DocEditor({ documentId }: DocEditorProps) {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [conflictDoc, setConflictDoc] = useState<DocumentDetail | null>(null);
  const [accessBanner, setAccessBanner] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

  const [shareOpen, setShareOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'create' | 'append'>('create');

  const docRef = useRef<DocumentDetail | null>(null);
  const versionRef = useRef<number>(1);
  const pendingContentRef = useRef<ProseMirrorDoc | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const isApplyingRemoteRef = useRef<boolean>(false);
  const saveInFlightRef = useRef<boolean>(false);
  const resaveQueuedRef = useRef<boolean>(false);
  const hydratedDocKeyRef = useRef<string | null>(null);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const saveDocument = useCallback(async () => {
    const activeDoc = docRef.current;
    const content = pendingContentRef.current;
    if (!activeDoc || activeDoc.role === 'viewer' || !content) {
      return;
    }

    if (saveInFlightRef.current) {
      resaveQueuedRef.current = true;
      return;
    }

    clearDebounce();
    saveInFlightRef.current = true;
    setSaveStatus('saving');

    try {
      const res = await api.updateDocument(activeDoc.id, {
        version: versionRef.current,
        content,
      });

      if (res.ok) {
        versionRef.current = res.document.version;
        docRef.current = res.document;
        setDoc(res.document);
        setConflictDoc(null);
        setAccessBanner(null);
        if (pendingContentRef.current === content) {
          pendingContentRef.current = null;
          setSaveStatus('saved');
        }
      } else if (res.status === 409) {
        setSaveStatus('conflict');
        setConflictDoc(res.current ?? null);
        resaveQueuedRef.current = false;
      } else if (res.status === 403 || res.status === 404) {
        setSaveStatus('error');
        setAccessBanner('Your access to this document has changed. Changes could not be saved.');
        resaveQueuedRef.current = false;
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    } finally {
      saveInFlightRef.current = false;
      if (resaveQueuedRef.current && pendingContentRef.current) {
        resaveQueuedRef.current = false;
        void saveDocument();
      }
    }
  }, [clearDebounce]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
        underline: false,
      }),
      UnderlineExtension,
      LinkExtension.configure({
        openOnClick: false,
        autolink: true,
      }),
      Placeholder.configure({
        placeholder: 'Start typing…',
      }),
    ],
    immediatelyRender: false,
    editable: false,
    onUpdate: ({ editor: instance }) => {
      if (isApplyingRemoteRef.current) {
        return;
      }
      const activeDoc = docRef.current;
      if (!activeDoc || activeDoc.role === 'viewer') {
        return;
      }
      pendingContentRef.current = instance.getJSON() as ProseMirrorDoc;
      setSaveStatus('dirty');
      clearDebounce();
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void saveDocument();
      }, AUTOSAVE_DEBOUNCE_MS);
    },
  });

  const applyRemoteDocument = useCallback(
    (nextDoc: DocumentDetail) => {
      clearDebounce();
      pendingContentRef.current = null;
      docRef.current = nextDoc;
      versionRef.current = nextDoc.version;
      setDoc(nextDoc);
      setConflictDoc(null);
      setAccessBanner(null);
      setSaveStatus(nextDoc.role === 'viewer' ? 'readonly' : 'saved');
      hydratedDocKeyRef.current = `${nextDoc.id}:${nextDoc.version}:${nextDoc.role}`;

      if (editor) {
        isApplyingRemoteRef.current = true;
        editor.setEditable(nextDoc.role !== 'viewer');
        editor.commands.setContent(nextDoc.content, { emitUpdate: false });
        isApplyingRemoteRef.current = false;
      }
    },
    [clearDebounce, editor],
  );

  useEffect(() => {
    ensureAgentBridge();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const key = `draftflow:import-warnings:${documentId}`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) {
      return;
    }
    window.sessionStorage.removeItem(key);
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const list = parsed.filter((item): item is string => typeof item === 'string');
        if (list.length > 0) {
          setImportWarnings(list);
        }
      }
    } catch {
      // Ignore malformed sessionStorage entry.
    }
  }, [documentId]);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setAccessBanner(null);
    setConflictDoc(null);

    const [usersResult, docResult] = await Promise.all([
      api.getUsers().catch(() => null),
      api
        .getDocument(documentId)
        .then((loaded) => ({ ok: true as const, doc: loaded }))
        .catch(() => ({ ok: false as const })),
    ]);

    if (usersResult) {
      setUsers(usersResult.users);
      setCurrentUser(usersResult.currentUser);
    }

    if (docResult.ok) {
      docRef.current = docResult.doc;
      versionRef.current = docResult.doc.version;
      pendingContentRef.current = null;
      hydratedDocKeyRef.current = null;
      setDoc(docResult.doc);
      setSaveStatus(docResult.doc.role === 'viewer' ? 'readonly' : 'saved');
      setNotFound(false);
    } else {
      docRef.current = null;
      pendingContentRef.current = null;
      setDoc(null);
      setNotFound(true);
    }

    setLoading(false);
  }, [documentId]);

  useEffect(() => {
    void loadWorkspaceData();
    return () => {
      clearDebounce();
    };
  }, [clearDebounce, loadWorkspaceData]);

  useEffect(() => {
    if (!editor || !doc) {
      return;
    }
    const nextKey = `${doc.id}:${doc.version}:${doc.role}`;
    if (hydratedDocKeyRef.current === nextKey) {
      editor.setEditable(doc.role !== 'viewer');
      return;
    }
    hydratedDocKeyRef.current = nextKey;
    isApplyingRemoteRef.current = true;
    editor.setEditable(doc.role !== 'viewer');
    editor.commands.setContent(doc.content, { emitUpdate: false });
    isApplyingRemoteRef.current = false;
  }, [doc, editor]);

  useEffect(() => {
    const flushDirty = () => {
      const activeDoc = docRef.current;
      const content = pendingContentRef.current;
      if (!activeDoc || activeDoc.role === 'viewer' || !content) {
        return;
      }
      clearDebounce();
      void api.updateDocument(
        activeDoc.id,
        {
          version: versionRef.current,
          content,
        },
        { keepalive: true },
      );
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDirty();
      }
    };

    const handlePageHide = () => {
      flushDirty();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [clearDebounce]);

  const handleRename = async (nextTitle: string) => {
    const activeDoc = docRef.current;
    if (!activeDoc || activeDoc.role === 'viewer') {
      return;
    }

    clearDebounce();
    setSaveStatus('saving');
    const pendingContent = pendingContentRef.current;

    try {
      const res = await api.updateDocument(activeDoc.id, {
        version: versionRef.current,
        title: nextTitle,
        ...(pendingContent ? { content: pendingContent } : {}),
      });

      if (res.ok) {
        versionRef.current = res.document.version;
        docRef.current = res.document;
        hydratedDocKeyRef.current = `${res.document.id}:${res.document.version}:${res.document.role}`;
        setDoc(res.document);
        setConflictDoc(null);
        setAccessBanner(null);
        if (pendingContent && pendingContentRef.current === pendingContent) {
          pendingContentRef.current = null;
        }
        setSaveStatus(pendingContentRef.current ? 'dirty' : 'saved');
      } else if (res.status === 409) {
        setSaveStatus('conflict');
        setConflictDoc(res.current ?? null);
      } else if (res.status === 403 || res.status === 404) {
        setSaveStatus('error');
        setAccessBanner('Your access to this document has changed. Changes could not be saved.');
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    }
  };

  const handleReloadLatest = async () => {
    if (conflictDoc) {
      applyRemoteDocument(conflictDoc);
      return;
    }
    try {
      const fresh = await api.getDocument(documentId);
      applyRemoteDocument(fresh);
    } catch {
      setAccessBanner('Unable to reload the latest document version.');
    }
  };

  const handleKeepMyVersion = async () => {
    const activeDoc = docRef.current;
    if (!activeDoc || activeDoc.role === 'viewer' || !editor) {
      return;
    }

    let baseVersion = conflictDoc?.version;
    if (baseVersion === undefined) {
      try {
        const latest = await api.getDocument(activeDoc.id);
        baseVersion = latest.version;
      } catch {
        setAccessBanner('Your access to this document has changed. Changes could not be saved.');
        return;
      }
    }

    clearDebounce();
    setSaveStatus('saving');
    const currentContent = editor.getJSON() as ProseMirrorDoc;
    pendingContentRef.current = currentContent;

    try {
      const res = await api.updateDocument(activeDoc.id, {
        version: baseVersion,
        title: activeDoc.title,
        content: currentContent,
      });

      if (res.ok) {
        versionRef.current = res.document.version;
        docRef.current = res.document;
        hydratedDocKeyRef.current = `${res.document.id}:${res.document.version}:${res.document.role}`;
        setDoc(res.document);
        setConflictDoc(null);
        setAccessBanner(null);
        if (pendingContentRef.current === currentContent) {
          pendingContentRef.current = null;
          setSaveStatus('saved');
        }
      } else if (res.status === 409) {
        setSaveStatus('conflict');
        setConflictDoc(res.current ?? null);
      } else if (res.status === 403 || res.status === 404) {
        setSaveStatus('error');
        setAccessBanner('Your access to this document has changed. Changes could not be saved.');
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    }
  };

  const handleSwitchUser = async (userId: string) => {
    if (pendingContentRef.current && docRef.current && docRef.current.role !== 'viewer') {
      await saveDocument();
    }
    await api.switchUser(userId);
    await loadWorkspaceData();
  };

  const handleExportMarkdown = async () => {
    const activeDoc = docRef.current;
    if (!activeDoc) {
      return;
    }
    if (pendingContentRef.current && activeDoc.role !== 'viewer') {
      await saveDocument();
    }
    const anchor = document.createElement('a');
    anchor.href = api.exportMarkdownUrl(activeDoc.id);
    anchor.download = '';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleExportPdf = () => {
    window.print();
  };

  const handleOpenImport = async (mode: 'create' | 'append') => {
    if (mode === 'append' && pendingContentRef.current) {
      await saveDocument();
    }
    setImportMode(mode);
    setImportOpen(true);
  };

  const handleImported = (importedDoc: DocumentDetail, warnings: string[]) => {
    if (importMode === 'create') {
      if (warnings.length > 0 && typeof window !== 'undefined') {
        window.sessionStorage.setItem(
          `draftflow:import-warnings:${importedDoc.id}`,
          JSON.stringify(warnings),
        );
      }
      router.push(`/docs/${importedDoc.id}`);
      return;
    }

    applyRemoteDocument(importedDoc);
    setImportWarnings(warnings);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F9FBFD]">
        <div className="h-16 border-b border-[#DADCE0] bg-white px-4">
          <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 animate-pulse rounded-lg bg-[#EDF2FA]" />
              <div className="space-y-1.5">
                <div className="h-4 w-48 animate-pulse rounded bg-[#F1F3F4]" />
                <div className="h-3 w-32 animate-pulse rounded bg-[#F1F3F4]" />
              </div>
            </div>
            <div className="h-9 w-36 animate-pulse rounded-full bg-[#F1F3F4]" />
          </div>
        </div>
        <div className="mx-auto my-8 max-w-[816px] rounded-sm border border-[#DADCE0] bg-white p-16 shadow-xs">
          <div className="space-y-4">
            <div className="h-7 w-2/3 animate-pulse rounded bg-[#F1F3F4]" />
            <div className="h-4 w-full animate-pulse rounded bg-[#F1F3F4]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[#F1F3F4]" />
            <div className="h-4 w-4/6 animate-pulse rounded bg-[#F1F3F4]" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !doc) {
    return (
      <div className="min-h-screen bg-[#F9FBFD] text-[#1F1F1F]">
        <header className="border-b border-[#DADCE0] bg-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5 no-underline">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1A73E8] text-white">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-lg font-semibold tracking-tight text-[#1F1F1F]">DraftFlow</span>
            </Link>
            <AccountSwitcher
              currentUser={currentUser}
              users={users}
              onSwitch={handleSwitchUser}
            />
          </div>
        </header>

        <main className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF2FA] text-[#1A73E8]">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-[#1F1F1F]">
            Document not found or you do not have access.
          </h1>
          <p className="mt-2 text-sm text-[#5F6368]">
            Switch demo accounts above or return to your workspace document list.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1557B0]"
          >
            Back to documents
          </Link>
        </main>
      </div>
    );
  }

  const isViewer = doc.role === 'viewer';

  return (
    <div className="min-h-screen bg-[#F9FBFD] text-[#1F1F1F]">
      <DocumentHeader
        document={doc}
        users={users}
        currentUser={currentUser}
        saveStatus={saveStatus}
        onRename={handleRename}
        onOpenShare={() => setShareOpen(true)}
        onOpenImport={(mode) => void handleOpenImport(mode)}
        onExportMarkdown={() => void handleExportMarkdown()}
        onExportPdf={handleExportPdf}
        onSwitchUser={handleSwitchUser}
      />

      {isViewer ? (
        <div
          data-testid="readonly-banner"
          className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
        >
          <div className="mx-auto flex max-w-[960px] items-center gap-2">
            <Eye className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              You have view-only access to this document. You can still export it to Markdown or
              PDF.
            </span>
          </div>
        </div>
      ) : null}

      {saveStatus === 'conflict' ? (
        <div
          role="alert"
          data-testid="conflict-banner"
          className="no-print border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950"
        >
          <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                This document was updated in another session. Reload the latest version or keep your
                edits.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => void handleReloadLatest()}
                className="rounded-full bg-amber-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800"
              >
                Reload latest
              </Button>
              <Button
                type="button"
                onClick={() => void handleKeepMyVersion()}
                className="rounded-full border border-amber-400 bg-white px-3.5 py-1.5 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100"
              >
                Keep my version
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {accessBanner ? (
        <div
          role="alert"
          className="no-print border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900"
        >
          <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{accessBanner}</span>
            </div>
            <Button
              type="button"
              onClick={() => void loadWorkspaceData()}
              className="rounded-full border border-red-300 bg-white px-3.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
            >
              Reload
            </Button>
          </div>
        </div>
      ) : null}

      {importWarnings.length > 0 ? (
        <div
          role="status"
          className="no-print border-b border-blue-200 bg-[#EDF2FA] px-4 py-2.5 text-xs text-[#001D35]"
        >
          <div className="mx-auto flex max-w-[960px] items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1A73E8]" aria-hidden="true" />
              <ul className="space-y-0.5">
                {importWarnings.map((warning, index) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
            </div>
            <Button
              type="button"
              aria-label="Dismiss import warnings"
              onClick={() => setImportWarnings([])}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-white/70"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <EditorToolbar editor={editor} disabled={isViewer} />

      <main className="px-4 pb-16 pt-4 print:p-0">
        <article
          data-testid="editor-sheet"
          className="doc-page-sheet mx-auto min-h-[1056px] w-full max-w-[816px] rounded-sm border border-[#DADCE0] bg-white px-8 py-12 shadow-xs sm:px-20 sm:py-16"
        >
          <h1 className="mb-6 hidden text-3xl font-bold tracking-tight text-black print:block">
            {doc.title}
          </h1>
          <div data-testid="editor-content">
            <EditorContent editor={editor} />
          </div>
        </article>
      </main>

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        document={doc}
        users={users}
        onDocumentUpdated={(fresh) => {
          docRef.current = fresh;
          versionRef.current = fresh.version;
          hydratedDocKeyRef.current = `${fresh.id}:${fresh.version}:${fresh.role}`;
          setDoc(fresh);
        }}
      />

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        mode={importMode}
        targetDocumentId={importMode === 'append' ? doc.id : undefined}
        targetVersion={importMode === 'append' ? versionRef.current : undefined}
        onImported={handleImported}
      />
    </div>
  );
}
