export interface User {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
}

export type ShareRole = 'viewer' | 'editor';
export type EffectiveRole = 'owner' | 'editor' | 'viewer';

export type ProseMirrorMark =
  | {
      type: 'bold' | 'italic' | 'underline' | 'strike' | 'code';
      attrs?: Record<string, never>;
    }
  | {
      type: 'link';
      attrs: {
        href: string;
        target?: string | null;
        rel?: string | null;
        class?: string | null;
      };
    };

export type ProseMirrorNode =
  | {
      type: 'doc';
      content: ProseMirrorNode[];
    }
  | {
      type: 'paragraph';
      content?: ProseMirrorNode[];
    }
  | {
      type: 'heading';
      attrs: {
        level: 1 | 2 | 3;
      };
      content?: ProseMirrorNode[];
    }
  | {
      type: 'bulletList';
      content?: ProseMirrorNode[];
    }
  | {
      type: 'orderedList';
      attrs?: {
        start?: number;
        type?: string | null;
      };
      content?: ProseMirrorNode[];
    }
  | {
      type: 'listItem';
      content?: ProseMirrorNode[];
    }
  | {
      type: 'blockquote';
      content?: ProseMirrorNode[];
    }
  | {
      type: 'codeBlock';
      attrs?: {
        language?: string | null;
      };
      content?: ProseMirrorNode[];
    }
  | {
      type: 'horizontalRule';
    }
  | {
      type: 'hardBreak';
    }
  | {
      type: 'text';
      text: string;
      marks?: ProseMirrorMark[];
    };

export interface ProseMirrorDoc {
  type: 'doc';
  content: ProseMirrorNode[];
}

export interface DocumentShare {
  documentId: string;
  userId: string;
  user: User;
  role: ShareRole;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  ownerId: string;
  owner: User;
  role: EffectiveRole;
  version: number;
  updatedAt: string;
  createdAt: string;
  shareCount: number;
  previewText: string;
}

export interface DocumentDetail extends DocumentSummary {
  content: ProseMirrorDoc;
  shares: DocumentShare[];
}
