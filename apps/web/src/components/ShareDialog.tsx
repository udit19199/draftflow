'use client';

import type { DocumentDetail, DocumentShare, ShareRole, User } from '@draftflow/shared';
import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { ChevronDown, Trash2, UserPlus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: DocumentDetail;
  users: User[];
  onDocumentUpdated: (document: DocumentDetail) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

const SELECT_ITEM_CLASS =
  'flex cursor-pointer items-center rounded-lg px-2.5 py-2 text-[13px] text-[#1F1F1F] outline-none transition-colors hover:bg-[#F1F3F4] data-[highlighted]:bg-[#EDF2FA] data-[selected]:bg-[#D3E3FD] data-[selected]:font-medium data-[selected]:text-[#0B57D0]';

export function ShareDialog({
  open,
  onOpenChange,
  document,
  users,
  onDocumentUpdated,
}: ShareDialogProps) {
  const isOwner = document.role === 'owner';

  const availableUsers = useMemo(() => {
    const sharedIds = new Set(document.shares.map((share) => share.userId));
    return users.filter((user) => user.id !== document.ownerId && !sharedIds.has(user.id));
  }, [document.ownerId, document.shares, users]);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    availableUsers[0]?.id ?? null,
  );
  const [selectedRole, setSelectedRole] = useState<ShareRole>('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedUserId || !availableUsers.some((user) => user.id === selectedUserId)) {
      setSelectedUserId(availableUsers[0]?.id ?? null);
    }
  }, [availableUsers, selectedUserId]);

  useEffect(() => {
    if (!open) {
      setError(null);
    }
  }, [open]);

  const refreshDocument = async () => {
    const fresh = await api.getDocument(document.id);
    onDocumentUpdated(fresh);
  };

  const handleAddShare = async () => {
    if (!selectedUserId || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.addShare(document.id, selectedUserId, selectedRole);
      await refreshDocument();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share document.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRole = async (share: DocumentShare, nextRole: ShareRole) => {
    if (busy || share.role === nextRole) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.updateShare(document.id, share.userId, nextRole);
      await refreshDocument();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update collaborator role.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveShare = async (userId: string) => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.removeShare(document.id, userId);
      await refreshDocument();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove collaborator.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => onOpenChange(nextOpen)}>
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" />
      <DialogContent
        data-testid="share-dialog"
        className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg font-semibold text-[#1F1F1F]">
              Share &ldquo;{document.title}&rdquo;
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs text-[#5F6368]">
              {isOwner
                ? 'Manage who can view or edit this document.'
                : 'Only the document owner can modify sharing permissions.'}
            </DialogDescription>
          </div>

          <DialogClose
            aria-label="Close share dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-[#5F6368] shadow-none transition-colors hover:bg-[#F1F3F4] hover:text-[#1F1F1F]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            {error}
          </div>
        ) : null}

        {isOwner && availableUsers.length > 0 ? (
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-[#444746]">Add people</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[180px] flex-1">
                <Select<string>
                  value={selectedUserId}
                  disabled={busy || availableUsers.length === 0}
                  onValueChange={(value) => setSelectedUserId(value)}
                >
                  <SelectTrigger
                    aria-label="Select collaborator"
                    className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#DADCE0] bg-white px-3 text-left text-[13px] text-[#1F1F1F] transition-colors hover:border-[#80868B] focus-visible:outline-2 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:bg-[#F8F9FA] disabled:text-[#5F6368]"
                  >
                    <SelectValue
                      placeholder={
                        availableUsers.length === 0
                          ? 'All demo users have access'
                          : 'Select collaborator'
                      }
                    />
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-[#5F6368]"
                      aria-hidden="true"
                    />
                  </SelectTrigger>
                  <SelectContent
                    sideOffset={6}
                    className="z-[60] min-w-[240px] rounded-xl border border-[#DADCE0] bg-white p-1 shadow-lg"
                  >
                    {availableUsers.map((user) => (
                      <SelectItem
                        key={user.id}
                        value={user.id}
                        label={`${user.name} (${user.email})`}
                        className={SELECT_ITEM_CLASS}
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium text-[#1F1F1F]">{user.name}</span>
                          <span className="truncate text-[11px] text-[#5F6368]">{user.email}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Select<ShareRole>
                value={selectedRole}
                disabled={busy || availableUsers.length === 0}
                onValueChange={(value) => {
                  if (value === 'editor' || value === 'viewer') {
                    setSelectedRole(value);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Collaborator role"
                  className="inline-flex h-10 min-w-[108px] items-center justify-between gap-2 rounded-lg border border-[#DADCE0] bg-white px-3 text-[13px] text-[#1F1F1F] transition-colors hover:border-[#80868B] focus-visible:outline-2 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:bg-[#F8F9FA] disabled:text-[#5F6368]"
                >
                  <SelectValue />
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#5F6368]" aria-hidden="true" />
                </SelectTrigger>
                <SelectContent
                  sideOffset={6}
                  className="z-[60] min-w-[128px] rounded-xl border border-[#DADCE0] bg-white p-1 shadow-lg"
                >
                  <SelectItem value="editor" label="Editor" className={SELECT_ITEM_CLASS}>
                    Editor
                  </SelectItem>
                  <SelectItem value="viewer" label="Viewer" className={SELECT_ITEM_CLASS}>
                    Viewer
                  </SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                data-testid="confirm-share-btn"
                disabled={busy || !selectedUserId}
                onClick={() => void handleAddShare()}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border-0 bg-[#1A73E8] px-4 text-sm font-medium text-white shadow-none transition-colors hover:bg-[#1557B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Share
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium text-[#444746]">People with access</p>
          <ul className="divide-y divide-[#F1F3F4] rounded-xl border border-[#DADCE0] bg-white">
            <li className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                  style={{ backgroundColor: document.owner.avatarColor }}
                  aria-hidden="true"
                >
                  {getInitials(document.owner.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-[#1F1F1F]">
                    {document.owner.name}
                  </p>
                  <p className="truncate text-xs text-[#5F6368]">{document.owner.email}</p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-medium text-[#5F6368]">Owner</span>
            </li>

            {document.shares.map((share) => (
              <li
                key={share.userId}
                data-testid={`share-row-${share.userId}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                    style={{ backgroundColor: share.user.avatarColor }}
                    aria-hidden="true"
                  >
                    {getInitials(share.user.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#1F1F1F]">
                      {share.user.name}
                    </p>
                    <p className="truncate text-xs text-[#5F6368]">{share.user.email}</p>
                  </div>
                </div>

                {isOwner ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Select<ShareRole>
                      value={share.role}
                      disabled={busy}
                      onValueChange={(nextRole) => {
                        if (nextRole === 'editor' || nextRole === 'viewer') {
                          void handleUpdateRole(share, nextRole);
                        }
                      }}
                    >
                      <SelectTrigger
                        aria-label={`Role for ${share.user.name}`}
                        className="inline-flex h-8 min-w-[96px] items-center justify-between gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#1F1F1F] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-2 focus-visible:outline-[#1A73E8] disabled:opacity-50"
                      >
                        <SelectValue />
                        <ChevronDown className="h-3.5 w-3.5 text-[#5F6368]" aria-hidden="true" />
                      </SelectTrigger>
                      <SelectContent
                        sideOffset={6}
                        className="z-[60] min-w-[120px] rounded-xl border border-[#DADCE0] bg-white p-1 shadow-lg"
                      >
                        <SelectItem value="editor" label="Editor" className={SELECT_ITEM_CLASS}>
                          Editor
                        </SelectItem>
                        <SelectItem value="viewer" label="Viewer" className={SELECT_ITEM_CLASS}>
                          Viewer
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${share.user.name}`}
                      onClick={() => void handleRemoveShare(share.userId)}
                      className="inline-flex h-8 !w-auto min-w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[#5F6368] shadow-none transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  </div>
                ) : (
                  <span className="shrink-0 rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs font-medium text-[#444746]">
                    {share.role === 'editor' ? 'Editor' : 'Viewer'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex justify-end">
          <DialogClose className="rounded-full border-0 bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white shadow-none transition-colors hover:bg-[#1557B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8]">
            Done
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
