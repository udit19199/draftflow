import type { ProseMirrorDoc, ProseMirrorMark, ProseMirrorNode } from './types';

export function prosemirrorToMarkdown(doc: ProseMirrorDoc, title?: string): string {
  const body = renderBlocks(doc.content, 0).join('\n\n').trim();
  const document = title === undefined ? body : `# ${escapeMarkdownText(title)}\n\n${body}`;
  return document.length === 0 ? '' : `${document}\n`;
}

function renderBlocks(nodes: ProseMirrorNode[], indent: number): string[] {
  const blocks: string[] = [];
  for (const node of nodes) {
    const rendered = renderBlock(node, indent);
    if (rendered.length > 0) blocks.push(rendered);
  }
  return blocks;
}

function renderBlock(node: ProseMirrorNode, indent: number): string {
  const prefix = ' '.repeat(indent);

  switch (node.type) {
    case 'paragraph':
      return prefix + renderInlineContent(node);
    case 'heading':
      return `${prefix}${'#'.repeat(node.attrs.level)} ${renderInlineContent(node)}`;
    case 'bulletList':
      return renderList(node, indent, false);
    case 'orderedList':
      return renderList(node, indent, true);
    case 'listItem':
      return renderListItem(node, indent, '-');
    case 'blockquote':
      return renderBlockquote(node, indent);
    case 'codeBlock':
      return renderCodeBlock(node, indent);
    case 'horizontalRule':
      return `${prefix}---`;
    case 'hardBreak':
      return '';
    case 'text':
      return prefix + renderInlineText(node);
    case 'doc':
      return renderBlocks(node.content, indent).join('\n\n');
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

function renderInlineContent(node: ProseMirrorNode): string {
  if (!('content' in node) || node.content === undefined) return '';
  return node.content.map(renderInlineNode).join('');
}

function renderInlineNode(node: ProseMirrorNode): string {
  switch (node.type) {
    case 'text':
      return renderInlineText(node);
    case 'hardBreak':
      return '  \n';
    default:
      return renderInlineContent(node);
  }
}

function renderInlineText(node: Extract<ProseMirrorNode, { type: 'text' }>): string {
  const marks = node.marks ?? [];
  if (marks.some((mark) => mark.type === 'code')) {
    return renderInlineCode(node.text);
  }

  let rendered = escapeMarkdownText(node.text);
  for (const mark of marks) {
    rendered = applyMark(rendered, mark);
  }
  return rendered;
}

function applyMark(text: string, mark: ProseMirrorMark): string {
  switch (mark.type) {
    case 'bold':
      return `**${text}**`;
    case 'italic':
      return `*${text}*`;
    case 'underline':
      return `<u>${text}</u>`;
    case 'strike':
      return `~~${text}~~`;
    case 'link':
      return `[${text}](${escapeLinkDestination(mark.attrs.href)})`;
    case 'code':
      return text;
    default: {
      const exhaustive: never = mark;
      return exhaustive;
    }
  }
}

function renderInlineCode(text: string): string {
  const backtickRuns = text.match(/`+/g) ?? [];
  const longestRun = backtickRuns.reduce((longest, run) => Math.max(longest, run.length), 0);
  const ticks = '`'.repeat(longestRun + 1);
  const needsPadding = text.startsWith('`') || text.endsWith('`') || text.startsWith(' ') || text.endsWith(' ');
  return needsPadding ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`;
}

function renderList(
  node: Extract<ProseMirrorNode, { type: 'bulletList' | 'orderedList' }>,
  indent: number,
  ordered: boolean,
): string {
  const items = (node.content ?? []).filter((child): child is Extract<ProseMirrorNode, { type: 'listItem' }> => child.type === 'listItem');
  const start = node.type === 'orderedList' ? (node.attrs?.start ?? 1) : 1;

  return items
    .map((item, index) => {
      const marker = ordered ? `${start + index}.` : '-';
      return renderListItem(item, indent, marker);
    })
    .join('\n');
}

function renderListItem(
  node: Extract<ProseMirrorNode, { type: 'listItem' }>,
  indent: number,
  marker: string,
): string {
  const prefix = ' '.repeat(indent);
  const continuationIndent = indent + marker.length + 1;
  const children = node.content ?? [];
  const firstChild = children[0];
  const firstLine = firstChild === undefined ? '' : renderInlineContent(firstChild);
  const continuation: string[] = [];

  for (const child of children.slice(1)) {
    const rendered = renderBlock(child, continuationIndent);
    if (rendered.length > 0) continuation.push(rendered);
  }

  const firstBlockIsNestedList = firstChild !== undefined && (firstChild.type === 'bulletList' || firstChild.type === 'orderedList');
  const head = firstBlockIsNestedList ? '' : firstLine;
  let nestedFirstBlock = '';
  if (firstChild !== undefined && (firstChild.type === 'bulletList' || firstChild.type === 'orderedList')) {
    nestedFirstBlock = renderBlock(firstChild, continuationIndent);
  }
  const body = [nestedFirstBlock, ...continuation].filter((part) => part.length > 0).join('\n');

  const itemHead = head.length === 0 ? `${prefix}${marker}` : `${prefix}${marker} ${head}`;
  if (body.length === 0) return itemHead;
  return `${itemHead}\n${body}`;
}

function renderBlockquote(node: Extract<ProseMirrorNode, { type: 'blockquote' }>, indent: number): string {
  const prefix = ' '.repeat(indent);
  const content = renderBlocks(node.content ?? [], 0).join('\n\n');
  if (content.length === 0) return `${prefix}>`;
  return content
    .split('\n')
    .map((line) => (line.length === 0 ? `${prefix}>` : `${prefix}> ${line}`))
    .join('\n');
}

function renderCodeBlock(node: Extract<ProseMirrorNode, { type: 'codeBlock' }>, indent: number): string {
  const prefix = ' '.repeat(indent);
  const language = node.attrs?.language ?? '';
  const code = plainCodeText(node).replace(/\n$/, '');
  return `${prefix}\`\`\`${language}\n${code}\n${prefix}\`\`\``;
}

function plainCodeText(node: ProseMirrorNode): string {
  if (node.type === 'text') return node.text;
  if (node.type === 'hardBreak') return '\n';
  if (!('content' in node) || node.content === undefined) return '';
  return node.content.map(plainCodeText).join('');
}

function escapeMarkdownText(text: string): string {
  return text.replace(/([\\`*_[\]])/g, '\\$1');
}

function escapeLinkDestination(href: string): string {
  return href.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}
