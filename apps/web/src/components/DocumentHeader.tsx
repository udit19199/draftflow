'use client';

import type { DocumentDetail, User } from '@draftflow/shared';
import { Button } from '@ui-sdk/react/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu';
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  Loader2,
  Lock,
  Printer,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AccountSwitcher } from './AccountSwitcher';

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error' | 'readonly';

export interface DocumentHeaderProps {
  document: DocumentDetail;
  users: User[];
  currentUser: User | null;
  saveStatus: SaveStatus;
  onRename: (title: string) => void | Promise<void>;
  onOpenShare: () => void;
  onOpenImport: (mode: 'create' | 'append') => void;
  onExportMarkdown: () => void;
  onExportPdf: () => void;
  onSwitchUser: (userId: string) => void | Promise<void>;
}

const MENU_ITEM_CLASS =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#1F1F1F] outline-none transition-colors hover:bg-[#F1F3F4] data-[highlighted]:bg-[#EDF2FA] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45';

function renderSaveStatus(saveStatus: SaveStatus) {
  switch (saveStatus) {
    case 'saved':
      return (
        <span className="inline-flex items-center gap-1 text-xs text-[#5F6368]">
          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          All changes saved
        </span>
      );
    case 'saving':
      return (
        <span className="inline-flex items-center gap-1 text-xs text-[#5F6368]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" aria-hidden="true" />
          Saving…
        </span>
      );
    case 'dirty':
      return <span className="text-xs text-[#5F6368]">Unsaved changes</span>;
    case 'conflict':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Sync conflict
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Save failed
        </span>
      );
    case 'readonly':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          View only
        </span>
      );
  }
}

export function DocumentHeader({
  document,
  users,
  currentUser,
  saveStatus,
  onRename,
  onOpenShare,
  onOpenImport,
  onExportMarkdown,
  onExportPdf,
  onSwitchUser,
}: DocumentHeaderProps) {
  const [titleDraft, setTitleDraft] = useState(document.title);
  const isViewer = document.role === 'viewer';
  const shareCount = document.shares.length;

  useEffect(() => {
    setTitleDraft(document.title);
  }, [document.id, document.title]);

  const commitTitle = () => {
    if (isViewer) {
      return;
    }
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(document.title);
      return;
    }
    if (trimmed !== document.title) {
      void onRename(trimmed);
    }
  };

  const ownershipLabel =
    document.role === 'owner'
      ? 'Owned by you'
      : `Shared by ${document.owner.name} · ${document.role === 'editor' ? 'Editor' : 'Viewer'}`;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#DADCE0] bg-white">
      <div className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/"
            aria-label="Back to DraftFlow documents"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1A73E8] text-white shadow-2xs transition-colors hover:bg-[#1557B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8]"
          >
            <FileText className="h-5 w-5" aria-hidden="true" />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                aria-label="Document title"
                data-testid="doc-title-input"
                value={titleDraft}
                readOnly={isViewer}
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  } else if (event.key === 'Escape') {
                    setTitleDraft(document.title);
                    event.currentTarget.blur();
                  }
                }}
                className={`min-w-[160px] max-w-[360px] flex-1 truncate rounded-md border border-transparent px-1.5 py-0.5 text-[17px] font-medium text-[#1F1F1F] transition-colors ${
                  isViewer
                    ? 'cursor-default bg-transparent focus:outline-none'
                    : 'hover:border-[#DADCE0] focus:border-[#1A73E8] focus:bg-white focus:outline-none'
                }`}
              />

              <span className="inline-flex shrink-0 items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] font-medium text-[#444746]">
                {ownershipLabel}
              </span>
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-3">
              <Menu
                onAction={(action) => {
                  if (action === 'import-new') {
                    onOpenImport('create');
                  } else if (action === 'import-append' && !isViewer) {
                    onOpenImport('append');
                  } else if (action === 'export-md') {
                    onExportMarkdown();
                  } else if (action === 'export-pdf') {
                    onExportPdf();
                  }
                }}
              >
                <MenuTrigger className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[13px] font-normal text-[#1F1F1F] transition-colors hover:bg-[#F1F3F4] focus-visible:outline-2 focus-visible:outline-[#1A73E8]">
                  File
                </MenuTrigger>

                <MenuContent
                  sideOffset={6}
                  align="start"
                  className="z-50 min-w-[250px] rounded-xl border border-[#DADCE0] bg-white p-1.5 shadow-lg"
                >
                  <MenuItem value="import-new" className={MENU_ITEM_CLASS}>
                    <FilePlus2 className="h-4 w-4 text-[#5F6368]" aria-hidden="true" />
                    Import file as new document
                  </MenuItem>
                  <MenuItem value="import-append" disabled={isViewer} className={MENU_ITEM_CLASS}>
                    <FileUp className="h-4 w-4 text-[#5F6368]" aria-hidden="true" />
                    Insert file into this document
                  </MenuItem>
                  <MenuItem value="export-md" className={MENU_ITEM_CLASS}>
                    <Download className="h-4 w-4 text-[#5F6368]" aria-hidden="true" />
                    Download as Markdown (.md)
                  </MenuItem>
                  <MenuItem value="export-pdf" className={MENU_ITEM_CLASS}>
                    <Printer className="h-4 w-4 text-[#5F6368]" aria-hidden="true" />
                    Export / Print as PDF
                  </MenuItem>
                </MenuContent>
              </Menu>

              <span data-testid="save-status" aria-live="polite" className="inline-flex items-center">
                {renderSaveStatus(saveStatus)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            data-testid="export-markdown-btn"
            onClick={onExportMarkdown}
            className="hidden items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1F1F] transition-colors hover:bg-[#F1F3F4] focus-visible:outline-2 focus-visible:outline-[#1A73E8] sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-[#5F6368]" aria-hidden="true" />
            Export .md
          </Button>

          <Button
            type="button"
            data-testid="print-pdf-btn"
            onClick={onExportPdf}
            className="hidden items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1F1F] transition-colors hover:bg-[#F1F3F4] focus-visible:outline-2 focus-visible:outline-[#1A73E8] sm:inline-flex"
          >
            <Printer className="h-3.5 w-3.5 text-[#5F6368]" aria-hidden="true" />
            PDF
          </Button>

          <Button
            type="button"
            data-testid="share-btn"
            onClick={onOpenShare}
            className="inline-flex items-center gap-2 rounded-full bg-[#C2E7FF] px-4 py-2 text-sm font-medium text-[#001D35] transition-colors hover:bg-[#B2DFFB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8]"
          >
            {shareCount > 0 ? (
              <Users className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Share</span>
            {shareCount > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/75 px-1.5 text-[11px] font-semibold text-[#001D35]">
                {shareCount}
              </span>
            ) : null}
          </Button>

          <AccountSwitcher currentUser={currentUser} users={users} onSwitch={onSwitchUser} />
        </div>
      </div>
    </header>
  );
}
