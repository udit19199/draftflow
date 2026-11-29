'use client';

import type { DocumentDetail } from '@draftflow/shared';
import { MAX_UPLOAD_BYTES, SUPPORTED_UPLOAD_EXTENSIONS } from '@draftflow/shared';
import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { FileUp, Loader2, X } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'append';
  targetDocumentId?: string;
  targetVersion?: number;
  onImported: (document: DocumentDetail, warnings: string[]) => void;
}

function validateFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = SUPPORTED_UPLOAD_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    return `Unsupported file type. Supported formats: ${SUPPORTED_UPLOAD_EXTENSIONS.join(', ')}.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'File exceeds the 5 MB upload limit.';
  }
  return null;
}

export function ImportDialog({
  open,
  onOpenChange,
  mode,
  targetDocumentId,
  targetVersion,
  onImported,
}: ImportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setDragging(false);
      setError(null);
    }
  }, [open]);

  const handleFile = async (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const res = await api.importFile(file, {
        mode,
        targetDocumentId,
        version: targetVersion,
      });
      onImported(res.document, res.warnings);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import file.');
    } finally {
      setUploading(false);
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!uploading) {
      setDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (uploading) {
      return;
    }
    const file = event.dataTransfer.files[0];
    if (file) {
      void handleFile(file);
    }
  };

  const title =
    mode === 'append' ? 'Insert file into this document' : 'Import file as new document';

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!uploading) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" />
      <DialogContent
        data-testid="import-dialog"
        className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle className="text-lg font-semibold text-[#1F1F1F]">{title}</DialogTitle>
            <DialogDescription className="mt-1 text-xs text-[#5F6368]">
              Supported formats: Markdown (.md), Plain Text (.txt), Word (.docx) — up to 5 MB.
            </DialogDescription>
          </div>

          <DialogClose
            aria-label="Close import dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-[#5F6368] shadow-none transition-colors hover:bg-[#F1F3F4] hover:text-[#1F1F1F]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        </div>

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-[#1A73E8] bg-[#EDF2FA]'
              : 'border-[#DADCE0] bg-[#F9FBFD] hover:border-[#AECBFA]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,.docx"
            data-testid="import-file-input"
            disabled={uploading}
            onChange={handleInputChange}
            className="sr-only"
          />

          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF2FA] text-[#1A73E8]">
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            ) : (
              <FileUp className="h-6 w-6" aria-hidden="true" />
            )}
          </div>

          <p className="text-sm font-medium text-[#1F1F1F]">
            {uploading ? 'Importing document…' : 'Drag and drop a file here'}
          </p>
          <p className="mt-1 text-xs text-[#5F6368]">
            Supported formats: Markdown (.md), Plain Text (.txt), Word (.docx) — up to 5 MB.
          </p>

          <Button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8] disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : 'Choose file'}
          </Button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex justify-end">
          <DialogClose className="rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-xs font-medium text-[#1F1F1F] transition-colors hover:bg-[#F1F3F4]">
            Cancel
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
