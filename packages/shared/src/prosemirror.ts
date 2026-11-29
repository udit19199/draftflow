import type { ProseMirrorDoc, ProseMirrorMark, ProseMirrorNode } from './types';

const MAX_DOC_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 24;
const SAFE_LINK_HREF = /^(https?:\/\/|mailto:)/i;

type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function ok<T>(value: T): ValidationResult<T> {
  return { ok: true, value };
}

function fail<T>(error: string): ValidationResult<T> {
  return { ok: false, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, allowedKeys: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowedKeys.includes(key));
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0);
    if (codePoint === undefined) continue;
    if (codePoint <= 0x7f) bytes += 1;
    else if (codePoint <= 0x7ff) bytes += 2;
    else if (codePoint <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

export function createEmptyDoc(): ProseMirrorDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function validateProseMirrorDoc(
  input: unknown,
): { ok: true; doc: ProseMirrorDoc } | { ok: false; error: string } {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(input);
  } catch {
    return { ok: false, error: 'Document content must be serializable JSON.' };
  }

  if (serialized === undefined) {
    return { ok: false, error: 'Document content must be a JSON object.' };
  }
  if (utf8ByteLength(serialized) > MAX_DOC_BYTES) {
    return { ok: false, error: 'Document content exceeds 2 MB.' };
  }
  if (!isRecord(input)) {
    return { ok: false, error: 'Document content must be an object.' };
  }
  if (input.type !== 'doc') {
    return { ok: false, error: 'Document root must have type "doc".' };
  }
  if (!hasOnlyKeys(input, ['type', 'content'])) {
    return { ok: false, error: 'Document root contains unsupported properties.' };
  }
  if (!Array.isArray(input.content)) {
    return { ok: false, error: 'Document root content must be an array.' };
  }

  const content = validateNodeList(input.content, 1);
  if (!content.ok) {
    return { ok: false, error: content.error };
  }

  return {
    ok: true,
    doc: {
      type: 'doc',
      content: content.value,
    },
  };
}

function validateNodeList(input: unknown[], depth: number): ValidationResult<ProseMirrorNode[]> {
  const nodes: ProseMirrorNode[] = [];
  for (const child of input) {
    const node = validateNode(child, depth);
    if (!node.ok) return node;
    nodes.push(node.value);
  }
  return ok(nodes);
}

function validateOptionalContent(
  record: Record<string, unknown>,
  depth: number,
): ValidationResult<ProseMirrorNode[] | undefined> {
  if (!('content' in record)) return ok(undefined);
  if (!Array.isArray(record.content)) {
    return fail('Node content must be an array when present.');
  }
  const content = validateNodeList(record.content, depth + 1);
  if (!content.ok) return content;
  return ok(content.value);
}

function validateNode(input: unknown, depth: number): ValidationResult<ProseMirrorNode> {
  if (depth > MAX_DEPTH) {
    return fail(`Document content exceeds the maximum nesting depth of ${MAX_DEPTH}.`);
  }
  if (!isRecord(input)) {
    return fail('Every node must be an object.');
  }
  if (typeof input.type !== 'string') {
    return fail('Every node must have a string type.');
  }

  switch (input.type) {
    case 'doc':
      return fail('A doc node is only valid at the document root.');
    case 'paragraph':
      return validateContainerNode(input, depth, 'paragraph', ['type', 'content']);
    case 'heading':
      return validateHeadingNode(input, depth);
    case 'bulletList':
      return validateContainerNode(input, depth, 'bulletList', ['type', 'content']);
    case 'orderedList':
      return validateOrderedListNode(input, depth);
    case 'listItem':
      return validateContainerNode(input, depth, 'listItem', ['type', 'content']);
    case 'blockquote':
      return validateContainerNode(input, depth, 'blockquote', ['type', 'content']);
    case 'codeBlock':
      return validateCodeBlockNode(input, depth);
    case 'horizontalRule':
      return validateLeafNode(input, 'horizontalRule');
    case 'hardBreak':
      return validateLeafNode(input, 'hardBreak');
    case 'text':
      return validateTextNode(input);
    default:
      return fail(`Unsupported node type "${input.type}".`);
  }
}

function validateContainerNode<TType extends 'paragraph' | 'bulletList' | 'listItem' | 'blockquote'>(
  record: Record<string, unknown>,
  depth: number,
  type: TType,
  allowedKeys: readonly string[],
): ValidationResult<Extract<ProseMirrorNode, { type: TType }>> {
  if (!hasOnlyKeys(record, allowedKeys)) {
    return fail(`A ${type} node contains unsupported properties.`);
  }
  const content = validateOptionalContent(record, depth);
  if (!content.ok) return content;

  const node = content.value === undefined ? { type } : { type, content: content.value };
  return ok(node as Extract<ProseMirrorNode, { type: TType }>);
}

function validateHeadingNode(
  record: Record<string, unknown>,
  depth: number,
): ValidationResult<Extract<ProseMirrorNode, { type: 'heading' }>> {
  if (!hasOnlyKeys(record, ['type', 'attrs', 'content'])) {
    return fail('A heading node contains unsupported properties.');
  }
  const headingAttrs = record.attrs;
  if (!isRecord(headingAttrs) || !hasOnlyKeys(headingAttrs, ['level'])) {
    return fail('A heading node must have attrs with only a level property.');
  }
  if (headingAttrs.level !== 1 && headingAttrs.level !== 2 && headingAttrs.level !== 3) {
    return fail('Heading level must be 1, 2, or 3.');
  }
  const content = validateOptionalContent(record, depth);
  if (!content.ok) return content;

  const level = headingAttrs.level as 1 | 2 | 3;
  const node =
    content.value === undefined
      ? { type: 'heading' as const, attrs: { level } }
      : { type: 'heading' as const, attrs: { level }, content: content.value };
  return ok(node);
}

function validateOrderedListNode(
  record: Record<string, unknown>,
  depth: number,
): ValidationResult<Extract<ProseMirrorNode, { type: 'orderedList' }>> {
  if (!hasOnlyKeys(record, ['type', 'attrs', 'content'])) {
    return fail('An orderedList node contains unsupported properties.');
  }

  let attrs: { start?: number; type?: string | null } | undefined;
  if ('attrs' in record) {
    const orderedListAttrs = record.attrs;
    if (!isRecord(orderedListAttrs) || !hasOnlyKeys(orderedListAttrs, ['start', 'type'])) {
      return fail('orderedList attrs may only contain start and type.');
    }
    attrs = {};
    if ('start' in orderedListAttrs) {
      const start = orderedListAttrs.start;
      if (typeof start !== 'number' || !Number.isInteger(start) || start < 1) {
        return fail('orderedList start must be a positive integer.');
      }
      attrs.start = start;
    }
    if ('type' in orderedListAttrs) {
      const listType = orderedListAttrs.type;
      if (typeof listType === 'string' || listType === null) {
        attrs.type = listType;
      } else {
        return fail('orderedList type must be a string or null.');
      }
    }
  }

  const content = validateOptionalContent(record, depth);
  if (!content.ok) return content;

  const node: Extract<ProseMirrorNode, { type: 'orderedList' }> = { type: 'orderedList' };
  if (attrs !== undefined) node.attrs = attrs;
  if (content.value !== undefined) node.content = content.value;
  return ok(node);
}

function validateCodeBlockNode(
  record: Record<string, unknown>,
  depth: number,
): ValidationResult<Extract<ProseMirrorNode, { type: 'codeBlock' }>> {
  if (!hasOnlyKeys(record, ['type', 'attrs', 'content'])) {
    return fail('A codeBlock node contains unsupported properties.');
  }

  let attrs: { language?: string | null } | undefined;
  if ('attrs' in record) {
    const codeBlockAttrs = record.attrs;
    if (!isRecord(codeBlockAttrs) || !hasOnlyKeys(codeBlockAttrs, ['language'])) {
      return fail('codeBlock attrs may only contain language.');
    }
    if ('language' in codeBlockAttrs) {
      const language = codeBlockAttrs.language;
      if (typeof language === 'string' || language === null) {
        attrs = { language };
      } else {
        return fail('codeBlock language must be a string or null.');
      }
    } else {
      attrs = {};
    }
  }

  const content = validateOptionalContent(record, depth);
  if (!content.ok) return content;

  const node: Extract<ProseMirrorNode, { type: 'codeBlock' }> = { type: 'codeBlock' };
  if (attrs !== undefined) node.attrs = attrs;
  if (content.value !== undefined) node.content = content.value;
  return ok(node);
}

function validateLeafNode<TType extends 'horizontalRule' | 'hardBreak'>(
  record: Record<string, unknown>,
  type: TType,
): ValidationResult<Extract<ProseMirrorNode, { type: TType }>> {
  if (!hasOnlyKeys(record, ['type'])) {
    return fail(`A ${type} node cannot have content or attrs.`);
  }
  return ok({ type } as Extract<ProseMirrorNode, { type: TType }>);
}

function validateTextNode(record: Record<string, unknown>): ValidationResult<Extract<ProseMirrorNode, { type: 'text' }>> {
  if (!hasOnlyKeys(record, ['type', 'text', 'marks'])) {
    return fail('A text node contains unsupported properties.');
  }
  const text = record.text;
  if (typeof text !== 'string') {
    return fail('A text node must have string text.');
  }

  const node: Extract<ProseMirrorNode, { type: 'text' }> = {
    type: 'text',
    text,
  };

  if ('marks' in record) {
    if (!Array.isArray(record.marks)) {
      return fail('Text marks must be an array.');
    }
    const marks: ProseMirrorMark[] = [];
    for (const markInput of record.marks) {
      const mark = validateMark(markInput);
      if (!mark.ok) return mark;
      marks.push(mark.value);
    }
    node.marks = marks;
  }

  return ok(node);
}

function validateMark(input: unknown): ValidationResult<ProseMirrorMark> {
  if (!isRecord(input) || typeof input.type !== 'string') {
    return fail('Every mark must be an object with a string type.');
  }

  if (input.type === 'link') {
    if (!hasOnlyKeys(input, ['type', 'attrs'])) {
      return fail('A link mark contains unsupported properties.');
    }
    const linkAttrs = input.attrs;
    if (!isRecord(linkAttrs) || !hasOnlyKeys(linkAttrs, ['href', 'target', 'rel', 'class'])) {
      return fail('A link mark must have attrs with only href, target, rel, and class.');
    }
    const href = linkAttrs.href;
    if (typeof href !== 'string') {
      return fail('A link mark must have string attrs.href.');
    }
    if (!SAFE_LINK_HREF.test(href)) {
      return fail('Link href must use http, https, or mailto.');
    }

    const attrs: { href: string; target?: string | null; rel?: string | null; class?: string | null } = { href };
    if ('target' in linkAttrs) {
      const target = linkAttrs.target;
      if (typeof target === 'string' || target === null) {
        attrs.target = target;
      } else {
        return fail('Link target must be a string or null.');
      }
    }
    if ('rel' in linkAttrs) {
      const rel = linkAttrs.rel;
      if (typeof rel === 'string' || rel === null) {
        attrs.rel = rel;
      } else {
        return fail('Link rel must be a string or null.');
      }
    }
    if ('class' in linkAttrs) {
      const cls = linkAttrs.class;
      if (typeof cls === 'string' || cls === null) {
        attrs.class = cls;
      } else {
        return fail('Link class must be a string or null.');
      }
    }
    return ok({ type: 'link', attrs });
  }

  switch (input.type) {
    case 'bold':
      return validateFormattingMark(input, 'bold');
    case 'italic':
      return validateFormattingMark(input, 'italic');
    case 'underline':
      return validateFormattingMark(input, 'underline');
    case 'strike':
      return validateFormattingMark(input, 'strike');
    case 'code':
      return validateFormattingMark(input, 'code');
    default:
      return fail(`Unsupported mark type "${input.type}".`);
  }
}

function validateFormattingMark(
  input: Record<string, unknown>,
  markType: 'bold' | 'italic' | 'underline' | 'strike' | 'code',
): ValidationResult<ProseMirrorMark> {
  if (!hasOnlyKeys(input, ['type', 'attrs'])) {
    return fail(`A ${markType} mark contains unsupported properties.`);
  }
  if ('attrs' in input) {
    const attrs = input.attrs;
    if (!isRecord(attrs) || Object.keys(attrs).length > 0) {
      return fail(`A ${markType} mark may only have empty attrs.`);
    }
    return ok({ type: markType, attrs: {} });
  }
  return ok({ type: markType });
}

export function extractPlainText(doc: ProseMirrorDoc, maxLen?: number): string {
  const parts: string[] = [];

  const appendNode = (node: ProseMirrorNode): void => {
    if (node.type === 'text') {
      parts.push(node.text);
      return;
    }
    if (node.type === 'hardBreak') {
      parts.push('\n');
      return;
    }
    if (node.type === 'horizontalRule') {
      parts.push('\n');
      return;
    }

    const hadContent = parts.length > 0 && !parts[parts.length - 1]?.endsWith('\n');
    if (hadContent) parts.push('\n');
    if ('content' in node && node.content !== undefined) {
      for (const child of node.content) appendNode(child);
    }
    parts.push('\n');
  };

  for (const node of doc.content) appendNode(node);

  const text = parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (maxLen === undefined || text.length <= maxLen) return text;
  if (maxLen <= 0) return '';
  if (maxLen === 1) return '…';
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}
