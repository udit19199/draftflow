import type { ProseMirrorDoc, ShareRole } from '@draftflow/shared';

export interface SeedUser {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
}

export interface SeedDocument {
  id: string;
  ownerId: string;
  title: string;
  content: ProseMirrorDoc;
  version: number;
}

export interface SeedShare {
  documentId: string;
  userId: string;
  role: ShareRole;
}

export const SEED_USERS: readonly SeedUser[] = [
  {
    id: 'alice',
    email: 'alice@ajaia.demo',
    name: 'Alice Chen',
    avatarColor: '#1a73e8',
  },
  {
    id: 'bob',
    email: 'bob@ajaia.demo',
    name: 'Bob Patel',
    avatarColor: '#188038',
  },
  {
    id: 'carol',
    email: 'carol@ajaia.demo',
    name: 'Carol Kim',
    avatarColor: '#e37400',
  },
];

export const SEED_DOCUMENTS: readonly SeedDocument[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    ownerId: 'alice',
    title: 'Q4 Product Launch Brief',
    version: 1,
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'Q4 Product Launch Brief' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'This brief aligns ' },
            { type: 'text', text: 'Product, Engineering, and Design', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' ahead of our ' },
            { type: 'text', text: 'November general availability', marks: [{ type: 'underline' }] },
            { type: 'text', text: ' milestone. Keep scope tight and ' },
            { type: 'text', text: 'customer-visible', marks: [{ type: 'italic' }] },
            { type: 'text', text: '.' },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Key Deliverables' }],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Rich document import', marks: [{ type: 'bold' }] },
                    { type: 'text', text: ' supporting DOCX, Markdown, and plain text files.' },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Role-based sharing', marks: [{ type: 'bold' }] },
                    { type: 'text', text: ' with instant viewer and editor permissions.' },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Optimistic version checks', marks: [{ type: 'bold' }] },
                    { type: 'text', text: ' to prevent silent overwrites across concurrent tabs.' },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Launch Sequence' }],
        },
        {
          type: 'orderedList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Freeze schema and API contracts by Friday.' }],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Run internal dogfooding with the support team.' }],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Publish release notes and enable rollout for 100% of workspaces.' }],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    ownerId: 'bob',
    title: 'Engineering Incident Runbook',
    version: 1,
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'Engineering Incident Runbook' }],
        },
        {
          type: 'blockquote',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Restore service first, preserve diagnostic evidence, and schedule the blameless postmortem within 48 hours.',
                },
              ],
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Immediate Triage Steps' }],
        },
        {
          type: 'orderedList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Acknowledge the alert and open a dedicated incident channel.' },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Verify database connectivity via /api/health and inspect connection pool saturation.' },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Roll back the most recent deployment if error rates exceed 1% over 5 minutes.' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    ownerId: 'alice',
    title: 'Architecture Scratchpad',
    version: 1,
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'Architecture Scratchpad' }],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Private working notes on storage layout, conflict handling, and document import pipelines.',
            },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Keep ProseMirror JSON as the canonical persisted representation.' },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Enforce optimistic concurrency using monotonically increasing integer versions.' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
];

export const SEED_SHARES: readonly SeedShare[] = [
  {
    documentId: '11111111-1111-4111-8111-111111111111',
    userId: 'bob',
    role: 'editor',
  },
  {
    documentId: '11111111-1111-4111-8111-111111111111',
    userId: 'carol',
    role: 'viewer',
  },
  {
    documentId: '22222222-2222-4222-8222-222222222222',
    userId: 'alice',
    role: 'viewer',
  },
];
