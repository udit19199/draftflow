# DraftFlow

DraftFlow is a collaborative document workspace with rich-text editing, server-enforced sharing permissions, file import, and Markdown/PDF export. It pairs a Next.js + React 19 + Tiptap (ProseMirror) frontend using the Vercel UI SDK (`@ui-sdk/react`, `@ui-sdk/core`) with a Bun + Hono API backed by Drizzle ORM, `postgres.js`, and Postgres.

- **Live deployment:** https://draftflow-hazel.vercel.app
- **GitHub repository:** https://github.com/udit19199/draftflow
- **Architecture diagram (interactive):** https://link.excalidraw.com/l/9pwrOc81bDT/7N6LuHq465f

## Seeded Demo Accounts

Use the one-click account switcher in the top header to switch users. No login or password is required.

| User | Email | ID | Seeded Documents & Access |
|---|---|---|---|
| Alice Chen | `alice@ajaia.demo` | `alice` | Owns **Q4 Product Launch Brief** (shared with Bob as Editor, Carol as Viewer) and **Architecture Scratchpad** (private) |
| Bob Patel | `bob@ajaia.demo` | `bob` | Owns **Engineering Incident Runbook** (shared with Alice as Viewer); Editor on **Q4 Product Launch Brief** |
| Carol Kim | `carol@ajaia.demo` | `carol` | Viewer on **Q4 Product Launch Brief** |

## Features & File Upload Rules

- **Rich-text editor (Tiptap / ProseMirror):** Headings (H1–H3), bold, italic, underline, strikethrough, inline code, bullet and numbered lists, blockquotes, code blocks, links, horizontal rules, and undo/redo.
- **Autosave & conflict handling:** Debounced 900 ms autosave, `keepalive` flush on tab close, and optimistic concurrency control (`version` check returning `409 Conflict` instead of silently overwriting another user's edits).
- **Sharing & ACL:** Owner, Editor, and Viewer roles enforced in SQL on every request. Unauthorized document URLs return `404` to prevent document ID enumeration.
- **File import:** Supports `.md`, `.txt`, and `.docx` files up to **5 MB**.
  - Validated on the server using magic bytes (ZIP `PK\x03\x04` for `.docx`).
  - Legacy binary `.doc` files are rejected.
  - Inline base64 images inside `.docx` files are omitted on import and surfaced with a notice.
- **Export:** Download any accessible document as `.md` or export via Print-to-PDF.

## Quickstart

### 1. Docker Compose (recommended)

Runs Postgres 16, the standalone Bun + Hono API, and the standalone Next.js frontend:

```bash
docker compose up --build
```

Open `http://localhost:3000`.

### 2. Local Development (Bun)

Requires Bun 1.4+ and a running Postgres 16 instance. Copy the example environment file and adjust it for your local Postgres; the schema and demo seed initialize automatically on first request:

```bash
cp .env.example .env
bun install
bun run dev
```

`DATABASE_URL` points the API at Postgres, and `SESSION_SECRET` signs session cookies. `SESSION_SECRET` must be set to a long random value in production.

### 3. Typecheck & End-to-End Tests

```bash
make check
make test
```

## Architecture

![DraftFlow System Design](./architecture-diagram.png)

Interactive Excalidraw scene: https://link.excalidraw.com/l/9pwrOc81bDT/7N6LuHq465f

See also:
- [ARCHITECTURE.md](./ARCHITECTURE.md) — design decisions, data model, concurrency, import pipeline, and real-time scaling path
- [AI_WORKFLOW.md](./AI_WORKFLOW.md) — tools, skills, AI trade-offs, and verification steps
- [SUBMISSION.md](./SUBMISSION.md) — submission inventory and 2-minute reviewer walkthrough
