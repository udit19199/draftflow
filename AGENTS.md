# DraftFlow: architecture and agent workflow

Lightweight collaborative document editor: Bun + Hono API (`apps/api`), Next.js + React 19 + Tiptap + Vercel UI SDK frontend (`apps/web`), shared schema/contracts (`packages/shared`), backed by Postgres (Neon in production, Docker Postgres locally).

## 1. Repository layout

```
packages/shared/   Strict ProseMirror JSON allowlist validator, Zod schemas, Markdown serializer, DTOs
apps/api/          Bun + Hono REST API, Drizzle ORM + postgres.js, ACL, optimistic locking, file import
apps/web/          Next.js App Router UI (Google Docs paper canvas, @ui-sdk/react chrome, Tiptap editor)
tests/e2e/         Minimal Playwright end-to-end suite covering core user journeys
.agents/skills/    Project skills (ui-sdk, vercel-react-best-practices, web-design-guidelines, create-verification-skill, verify-draftflow)
```

## 2. Core engineering invariants

- **Document storage:** Store canonical ProseMirror/Tiptap JSON in Postgres `JSONB`. Validate every write through `validateProseMirrorDoc()` in `packages/shared/src/prosemirror.ts` before it reaches Postgres. Never store raw HTML.
- **Optimistic concurrency:** Every document carries a monotonic integer `version`. `PUT /api/documents/:id` requires `version` and executes a conditional update (`WHERE id = $1 AND version = $2`). Version mismatches return `409 Conflict` with `{ error, current }`.
- **Authorization (IDOR-safe):** Resolve effective role (`owner | editor | viewer`) in SQL on every request. Unauthorized or missing document IDs return `404` (never `403`). `viewer` write attempts return `403`. Only `owner` may delete documents or manage shares. Reject owner self-share with `400`.
- **File import:** Accept `.md`, `.txt`, and `.docx` up to 5 MB (`MAX_UPLOAD_BYTES`). Verify magic bytes (`PK\x03\x04` for `.docx`, reject binary `.doc` OLE headers and binary payloads in `.md`/`.txt`). Convert on the server (`mammoth` / `marked`), strip inline base64 images, sanitize HTML with a strict allowlist, convert to ProseMirror JSON, and validate through `validateProseMirrorDoc()`.
- **Database driver:** Use `postgres` (`postgres.js`) with `prepare: false` for Neon PgBouncer `-pooler` compatibility. Auto-bootstrap schema and idempotent demo seed on first request so fresh Postgres instances work with zero manual setup.

## 3. API contract

| Method & Path | Behavior |
|---|---|
| `GET /api/health` | `200 { ok: true, db: "connected" }` |
| `GET /api/users` | `200 { users, currentUser }` |
| `POST /api/auth/switch` | Sets signed HTTP-only session cookie `draftflow_uid` for a seeded user |
| `GET /api/documents?scope=all\|owned\|shared&q=` | Lists visible documents with ownership, effective role, share count, and preview text |
| `POST /api/documents` | Creates a document owned by the active user (`201`) |
| `GET /api/documents/:id` | Returns full document + shares (`404` if unauthorized) |
| `PUT /api/documents/:id` | Conditional version update for title/content (`200`, `403` viewer, `404` unauthorized, `409` conflict) |
| `DELETE /api/documents/:id` | Owner-only deletion (`204`) |
| `POST /api/documents/import` | Multipart upload (`.md`, `.txt`, `.docx`, max 5 MB), `mode=create\|append` |
| `GET /api/documents/:id/export?format=md` | Downloads Markdown export |
| `GET/POST/PATCH/DELETE /api/documents/:id/shares` | Owner-only collaborator management (`viewer` / `editor`) |

## 4. UI SDK (`@ui-sdk/react`) rules

Before building or editing UI components with `@ui-sdk/react`, follow `.agents/skills/ui-sdk/SKILL.md` and read `apps/web/node_modules/@ui-sdk/react/docs/llms.txt`. Import each component from its own subpath (for example `@ui-sdk/react/button`, `@ui-sdk/react/dialog`, `@ui-sdk/react/tabs`, `@ui-sdk/react/menu`, `@ui-sdk/react/select`, `@ui-sdk/react/toggle`). Keep `@layer ui-sdk;` at the top of `apps/web/src/app/globals.css`.

## 5. Verification & commands

- Typecheck all workspaces: `make check` (`bun run check`)
- Run Playwright end-to-end tests: `make test` (`bun run test:e2e`)
- Run full Docker stack locally: `make docker-up` / `make docker-down`
- Keep tests minimal and end-to-end only (Playwright); do not add unit-test bloat.
- Before marking UI or API changes done, follow `.agents/skills/verify-draftflow/SKILL.md` and verify against a running app.
