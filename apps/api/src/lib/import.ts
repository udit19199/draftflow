import type { ProseMirrorDoc, ProseMirrorMark, ProseMirrorNode } from '@draftflow/shared';
import {
  MAX_UPLOAD_BYTES,
  SUPPORTED_UPLOAD_EXTENSIONS,
  createEmptyDoc,
  validateProseMirrorDoc,
} from '@draftflow/shared';
import { parseHTML } from 'linkedom';
import mammoth from 'mammoth';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export class ImportError extends Error {
  readonly status: 400 | 413;

  constructor(message: string, status: 400 | 413 = 400) {
    super(message);
    this.name = 'ImportError';
    this.status = status;
  }
}

interface SimpleDomNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly textContent: string | null;
  readonly childNodes: ArrayLike<SimpleDomNode>;
  getAttribute?: (name: string) => string | null;
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'hr',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'del',
    'a',
  ],
  allowedAttributes: {
    a: ['href'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesAppliedToAttributes: ['href'],
  disallowedTagsMode: 'discard',
};

const BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'blockquote',
  'pre',
  'hr',
]);

function getExtension(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? '';
  const dotIndex = base.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === base.length - 1) {
    return '';
  }
  return base.slice(dotIndex).toLowerCase();
}

function deriveTitle(filename: string): string {
  const base = (filename.split(/[/\\]/).pop() ?? '').trim();
  const withoutExt = base.replace(/\.[^.]+$/, '').trim();
  const normalized = withoutExt.replace(/\s+/g, ' ').slice(0, 200).trim();
  return normalized.length > 0 ? normalized : 'Imported document';
}

function hasMagicBytes(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.byteLength < signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function plainTextToHtml(text: string): string {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (cleaned.length === 0) {
    return '<p></p>';
  }
  return cleaned
    .split(/\r?\n\r?\n+/)
    .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br />')}</p>`)
    .join('\n');
}

function appendMark(marks: readonly ProseMirrorMark[], mark: ProseMirrorMark): ProseMirrorMark[] {
  if (marks.some((existing) => existing.type === mark.type)) {
    return [...marks];
  }
  return [...marks, mark];
}

function isSafeHref(href: string): boolean {
  const lower = href.trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:');
}

function collectInlineNodes(
  node: SimpleDomNode,
  activeMarks: readonly ProseMirrorMark[],
): ProseMirrorNode[] {
  if (node.nodeType === 3) {
    const rawText = node.textContent ?? '';
    const normalized = rawText.replace(/\r?\n/g, ' ');
    if (normalized.length === 0) {
      return [];
    }
    const textNode: ProseMirrorNode =
      activeMarks.length > 0
        ? { type: 'text', text: normalized, marks: [...activeMarks] }
        : { type: 'text', text: normalized };
    return [textNode];
  }

  if (node.nodeType !== 1) {
    return [];
  }

  const tag = node.nodeName.toLowerCase();
  if (tag === 'br') {
    return [{ type: 'hardBreak' }];
  }

  let nextMarks: readonly ProseMirrorMark[] = activeMarks;
  switch (tag) {
    case 'strong':
    case 'b':
      nextMarks = appendMark(activeMarks, { type: 'bold' });
      break;
    case 'em':
    case 'i':
      nextMarks = appendMark(activeMarks, { type: 'italic' });
      break;
    case 'u':
      nextMarks = appendMark(activeMarks, { type: 'underline' });
      break;
    case 's':
    case 'del':
      nextMarks = appendMark(activeMarks, { type: 'strike' });
      break;
    case 'code':
      nextMarks = appendMark(activeMarks, { type: 'code' });
      break;
    case 'a': {
      const href = node.getAttribute?.('href')?.trim() ?? '';
      if (href.length > 0 && isSafeHref(href)) {
        nextMarks = appendMark(activeMarks, { type: 'link', attrs: { href } });
      }
      break;
    }
    default:
      break;
  }

  const result: ProseMirrorNode[] = [];
  const children = Array.from(node.childNodes);
  for (const child of children) {
    result.push(...collectInlineNodes(child, nextMarks));
  }
  return result;
}

function trimEdgeWhitespaceInlines(inlines: ProseMirrorNode[]): ProseMirrorNode[] {
  if (inlines.length === 0) {
    return [];
  }
  const hasVisibleContent = inlines.some(
    (node) => node.type !== 'text' || (node.text !== undefined && node.text.trim().length > 0),
  );
  if (!hasVisibleContent) {
    return [];
  }
  return inlines;
}

function convertListItem(liNode: SimpleDomNode): ProseMirrorNode {
  const blocks: ProseMirrorNode[] = [];
  let pendingInlines: ProseMirrorNode[] = [];

  const flushInlines = (): void => {
    const trimmed = trimEdgeWhitespaceInlines(pendingInlines);
    if (trimmed.length > 0) {
      blocks.push({ type: 'paragraph', content: trimmed });
    }
    pendingInlines = [];
  };

  for (const child of Array.from(liNode.childNodes)) {
    if (child.nodeType === 1 && BLOCK_TAGS.has(child.nodeName.toLowerCase())) {
      flushInlines();
      blocks.push(...convertBlockNode(child));
    } else {
      pendingInlines.push(...collectInlineNodes(child, []));
    }
  }
  flushInlines();

  if (blocks.length === 0) {
    blocks.push({ type: 'paragraph' });
  }

  return {
    type: 'listItem',
    content: blocks,
  };
}

function convertBlockContainer(container: SimpleDomNode): ProseMirrorNode[] {
  const blocks: ProseMirrorNode[] = [];
  let pendingInlines: ProseMirrorNode[] = [];

  const flushInlines = (): void => {
    const trimmed = trimEdgeWhitespaceInlines(pendingInlines);
    if (trimmed.length > 0) {
      blocks.push({ type: 'paragraph', content: trimmed });
    }
    pendingInlines = [];
  };

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 1 && BLOCK_TAGS.has(child.nodeName.toLowerCase())) {
      flushInlines();
      blocks.push(...convertBlockNode(child));
    } else {
      pendingInlines.push(...collectInlineNodes(child, []));
    }
  }
  flushInlines();

  return blocks;
}

function convertBlockNode(node: SimpleDomNode): ProseMirrorNode[] {
  if (node.nodeType !== 1) {
    return [];
  }

  const tag = node.nodeName.toLowerCase();

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const rawLevel = Number(tag.slice(1));
      const level: 1 | 2 | 3 = rawLevel <= 1 ? 1 : rawLevel === 2 ? 2 : 3;
      const inlines = trimEdgeWhitespaceInlines(
        Array.from(node.childNodes).flatMap((child) => collectInlineNodes(child, [])),
      );
      if (inlines.length === 0) {
        return [];
      }
      return [{ type: 'heading', attrs: { level }, content: inlines }];
    }

    case 'p': {
      const inlines = trimEdgeWhitespaceInlines(
        Array.from(node.childNodes).flatMap((child) => collectInlineNodes(child, [])),
      );
      if (inlines.length === 0) {
        return [];
      }
      return [{ type: 'paragraph', content: inlines }];
    }

    case 'ul':
    case 'ol': {
      const listType = tag === 'ul' ? 'bulletList' : 'orderedList';
      const items: ProseMirrorNode[] = [];
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 1 && child.nodeName.toLowerCase() === 'li') {
          items.push(convertListItem(child));
        }
      }
      if (items.length === 0) {
        return [];
      }
      return [{ type: listType, content: items }];
    }

    case 'blockquote': {
      const innerBlocks = convertBlockContainer(node);
      if (innerBlocks.length === 0) {
        return [];
      }
      return [{ type: 'blockquote', content: innerBlocks }];
    }

    case 'pre': {
      const codeText = (node.textContent ?? '').replace(/\r\n/g, '\n');
      if (codeText.length === 0) {
        return [{ type: 'codeBlock' }];
      }
      return [
        {
          type: 'codeBlock',
          content: [{ type: 'text', text: codeText }],
        },
      ];
    }

    case 'hr':
      return [{ type: 'horizontalRule' }];

    default:
      return convertBlockContainer(node);
  }
}

function htmlToProseMirrorDoc(cleanHtml: string): ProseMirrorDoc {
  const { document } = parseHTML(`<!doctype html><html><body>${cleanHtml}</body></html>`);
  const body = document.body as unknown as SimpleDomNode | null;
  if (!body) {
    return createEmptyDoc();
  }

  const content = convertBlockContainer(body);
  if (content.length === 0) {
    return createEmptyDoc();
  }

  return {
    type: 'doc',
    content,
  };
}

export async function importUploadedFile(
  file: File,
): Promise<{ title: string; content: ProseMirrorDoc; warnings: string[] }> {
  if (file.size <= 0) {
    throw new ImportError('Uploaded file is empty.', 400);
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ImportError(
      `File exceeds the maximum allowed size of ${Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
      413,
    );
  }

  const ext = getExtension(file.name);
  const allowedExtensions: readonly string[] = SUPPORTED_UPLOAD_EXTENSIONS;
  if (!allowedExtensions.includes(ext) || (ext !== '.docx' && ext !== '.md' && ext !== '.txt')) {
    throw new ImportError('Unsupported file type. Upload a .docx, .md, or .txt file.', 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new ImportError('Uploaded file is empty.', 400);
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImportError(
      `File exceeds the maximum allowed size of ${Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
      413,
    );
  }

  if (hasMagicBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    throw new ImportError('Legacy .doc files are not supported. Save the file as .docx and retry.', 400);
  }

  const warnings: string[] = [];
  let rawHtml: string;

  if (ext === '.docx') {
    if (!hasMagicBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
      throw new ImportError('Invalid .docx file: expected a valid Office Open XML archive.', 400);
    }

    let omittedImages = 0;
    try {
      const buffer = Buffer.from(bytes);
      const result = await mammoth.convertToHtml(
        { buffer },
        {
          convertImage: mammoth.images.imgElement(async () => {
            omittedImages += 1;
            return { src: '' };
          }),
        },
      );
      rawHtml = result.value;
    } catch {
      throw new ImportError('Unable to parse .docx file. The archive may be corrupted.', 400);
    }

    if (omittedImages > 0) {
      warnings.push(
        `${omittedImages} embedded ${omittedImages === 1 ? 'image was' : 'images were'} omitted during import.`,
      );
    }
  } else {
    if (bytes.includes(0x00)) {
      throw new ImportError(`Invalid ${ext} file: binary content is not allowed.`, 400);
    }

    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
    if (ext === '.md') {
      rawHtml = await marked.parse(text, { gfm: true, breaks: false });
    } else {
      rawHtml = plainTextToHtml(text);
    }
  }

  const cleanHtml = sanitizeHtml(rawHtml, SANITIZE_OPTIONS);
  const content = htmlToProseMirrorDoc(cleanHtml);

  const validation = validateProseMirrorDoc(content);
  if (!validation.ok) {
    throw new ImportError(validation.error, 400);
  }

  return {
    title: deriveTitle(file.name),
    content: validation.doc,
    warnings,
  };
}
