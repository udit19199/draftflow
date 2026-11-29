# DraftFlow Architecture

## 1. What We Prioritized & Why

DraftFlow focuses on the parts of a document workspace where bugs hurt users fastest:

- **Editing reliability & lossless storage:** ProseMirror JSON stored directly in Postgres `JSONB` so headings, nested lists, links, and formatting marks round-trip without parser drift.
- **Real access control:** Owner, Editor, and Viewer roles computed in SQL on every read and write, with `404` responses on unauthorized IDs to block IDOR probing.
- **Safe import & useful export:** Server-side `.md`, `.txt`, and `.docx` ingestion with magic-byte checks and strict allowlist DOM-to-ProseMirror normalization, paired with clean `.md` export and Print-to-PDF.
- **Zero-sleep demo + portable containers:** Next.js mounts the Hono API on Vercel + Neon Postgres so reviewers never wait on a cold container, while `docker-compose.yml` builds standalone Bun + Next.js + Postgres 16 containers ready for AWS ECS or DigitalOcean.

## 2. System Diagram

![DraftFlow System Design](./architecture-diagram.png)

Interactive Excalidraw scene: https://link.excalidraw.com/l/9pwrOc81bDT/7N6LuHq465f

## 3. Key Architectural Decisions & Lessons Applied

### Canonical ProseMirror JSON in Postgres `JSONB`

Documents store their canonical body as ProseMirror JSON in a Postgres `JSONB` column rather than raw HTML or Markdown text.

- **Round-trip fidelity:** Markdown loses rich attributes (underline, nested formatting metadata) and raw HTML drifts across browser serialization quirks. ProseMirror JSON matches Tiptap's in-memory schema 1:1.
- **XSS boundary:** Every write runs through a recursive allowlist validator (`validateProseMirrorDoc()`) in `packages/shared` that checks node types, mark types, attribute keys, and safe link protocols (`http:`, `https:`, `mailto:`). Invalid or injected nodes are rejected before touching the database.
- **Ready for CRDTs:** When moving to real-time collaboration, ProseMirror JSON seeds a Yjs `Y.XmlFragment` directly with no format migration.

### Optimistic Concurrency Control (`version` + `409 Conflict`)

Autosave runs on a 900 ms debounce during typing and triggers a `fetch(..., { keepalive: true })` flush on page unload so edits survive tab closes.

- Every `PUT /api/documents/:id` sends the client's current `version`.
- The SQL update executes `WHERE id = $1 AND version = $2` and increments `version` atomically.
- If another editor saved first, the API returns `409 Conflict` with the server's latest document state (`current`). The UI shows a conflict banner so the user can reload the newer version or explicitly overwrite it.
- **Why not partial Operational Transform (OT):** Server-mediated OT (as in Google Docs) requires a complete, proven transformation matrix across every operation pair; a partial implementation silently corrupts document state. Explicit version-conflict resolution keeps data integrity airtight within scope.

### Server-Side File Import Pipeline

Uploads accept `.md`, `.txt`, and `.docx` files up to 5 MB and run entirely on the server:

1. **Size & magic-byte check:** Rejects files over 5 MB and inspects leading bytes (`PK\x03\x04` ZIP signature required for `.docx`; legacy OLE2 binary `.doc` files are rejected with a clear error).
2. **Format conversion:** `.docx` parses via `mammoth`, `.md` parses via `marked`, and `.txt` maps paragraphs directly. Inline base64 images inside `.docx` files are stripped rather than stuffed into `JSONB`, and the response includes a user-facing notice.
3. **Allowlist DOM-to-ProseMirror normalization:** Converted HTML is parsed with `linkedom`, unsafe element subtrees (`script`, `style`, `iframe`, `svg`, `object`, `embed`, `img`, etc.) are discarded outright, only allowlisted formatting tags and `http:`/`https:`/`mailto:` links are mapped into ProseMirror JSON, and the output passes `validateProseMirrorDoc()` before insert. Raw HTML is never stored or rendered.

### Relational ACL & IDOR Protection

Schema lives in Drizzle ORM over three core tables:

- `users` (`id`, `name`, `email`)
- `documents` (`id`, `title`, `content` JSONB, `owner_id`, `version`, `created_at`, `updated_at`)
- `document_shares` (`document_id`, `user_id`, `role`, `created_at`) with `ON DELETE CASCADE` on `document_id` and a unique constraint on `(document_id, user_id)`

Composite indexes on `(document_id, user_id)` and `(owner_id, updated_at)` keep list and permission lookups fast. Every document endpoint resolves the effective role in SQL (`owner` if `documents.owner_id = caller`, otherwise `document_shares.role`). Requests for documents the caller cannot access return `404 Not Found` rather than `403 Forbidden`, preventing callers from discovering private document IDs.

### Deployment & Portability

The API is written as a plain Hono app using Drizzle ORM + `postgres.js` (`prepare: false` for PgBouncer transaction pooling compatibility):

- **Production (Vercel + Neon):** Next.js mounts the Hono app directly in an App Router catch-all route and connects to Neon's pooled `-pooler` connection string. Zero idle spin-down for reviewers.
- **Containerized (Docker Compose / AWS ECS / DigitalOcean):** `docker-compose.yml` runs three services — `api` (standalone Bun image), `web` (Next.js standalone image), and `postgres` (Postgres 16) — without changing API business logic.

### Scaling Path to Real-Time Collaboration

To support ~100 concurrent editors per document:

1. **Dedicated WebSocket tier:** Run a Hocuspocus (Yjs) WebSocket service alongside the REST API, routed via consistent hashing on `documentId` so active clients on the same document hit the same instance.
2. **Seed from Postgres:** When the first editor joins a room, load the canonical ProseMirror `JSONB` from Postgres into a `Y.Doc`.
3. **Cross-instance fan-out:** Use Redis Pub/Sub to propagate awareness (cursors, active selections) and Yjs update frames during rolling deploys or multi-pod routing.
4. **Durable persistence:** Append binary Yjs updates to an append-only edit log for crash recovery, and asynchronously compact them back to Postgres ProseMirror `JSONB` (plus object storage snapshots for version history) on an interval and when the room empties.

## 4. Intentional Scope Cuts & Next 2–4 Hours

### Cut for this build

- Real-time collaborative cursors and CRDT sync (Yjs / WebSockets)
- Version history timeline and side-by-side diffs
- Inline comments and suggested edits
- Real OAuth/SSO login and pending email invites for users not yet in the database

### What I would build next (2–4 hours)

1. **Live presence & co-editing:** Add a Hocuspocus Yjs service seeded from the existing ProseMirror `JSONB` column, wiring Tiptap's collaboration and cursor extensions.
2. **Version history snapshots:** Persist periodic snapshots into `document_versions` on save/conflict and add a read-only restore drawer.
3. **Anchored comments:** Store ProseMirror text-range marks linked to comment threads in Postgres.
4. **Auth & email invites:** Swap the demo header switcher for OAuth sessions and add pending invite tokens for external email addresses.
