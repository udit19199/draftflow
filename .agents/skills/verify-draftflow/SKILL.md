---
name: verify-draftflow
description: Verify DraftFlow end-to-end in a real browser with Playwright against Postgres, covering document editing, autosave and 409 conflicts, file import, sharing ACL and IDOR checks, and Markdown/PDF export.
---

# Verify DraftFlow

Use this skill to verify DraftFlow features in a real browser against a live Postgres database (local Bun dev, Docker Compose, or deployed Vercel + Neon).

## Launch

Pick one target environment and set `BASE_URL` (default: `http://localhost:3000`):

1. **Docker Compose (full container check):**
   ```bash
   docker compose up --build -d
   ```
   Wait until `http://localhost:3000` (Next.js web) and `http://localhost:4000/api/health` (Bun + Hono API) return HTTP `200`.

2. **Local Bun dev:**
   Requires Postgres 16 running and `DATABASE_URL` configured (schema and demo seed initialize automatically on first request).
   ```bash
   bun run dev
   ```
   Web serves at `http://localhost:3000` (proxying `/api/*` to the Hono API at `http://localhost:4000`).

3. **Live Vercel + Neon deployment:**
   Set `BASE_URL=https://draftflow-hazel.vercel.app` (same-origin `/api/*` mounted inside Next.js).

Seeded demo accounts available in every environment:
- `alice` — Alice Chen (`alice@ajaia.demo`) — owns **Q4 Product Launch Brief** (Bob: Editor, Carol: Viewer) and **Architecture Scratchpad** (private)
- `bob` — Bob Patel (`bob@ajaia.demo`) — owns **Engineering Incident Runbook** (Alice: Viewer); Editor on **Q4 Product Launch Brief**
- `carol` — Carol Kim (`carol@ajaia.demo`) — Viewer on **Q4 Product Launch Brief**

## Doctor

Run these preflight checks before driving UI flows. Stop and fix any failure first:

1. **Health endpoint:**
   ```bash
   curl -sf "${BASE_URL:-http://localhost:3000}/api/health"
   ```
   Expect HTTP `200` with JSON ok response.
2. **Seeded users present:**
   ```bash
   curl -sf "${BASE_URL:-http://localhost:3000}/api/users"
   ```
   Expect `alice`, `bob`, and `carol`.
3. **Database seeded:**
   ```bash
   curl -sf "${BASE_URL:-http://localhost:3000}/api/documents"
   ```
   Expect **Q4 Product Launch Brief**, **Engineering Incident Runbook**, and **Architecture Scratchpad** in Alice's default list.
4. **Typecheck & build clean:**
   ```bash
   make check
   ```
5. **Playwright ready:**
   Confirm Chromium is installed (`bunx playwright --version`).

## Drive

Open `features/README.md` and run the feature guide that matches the area under test:

- [features/document-editing.md](./features/document-editing.md) — create, edit, format, 900 ms autosave, reload persistence, unload flush, `409 Conflict` handling
- [features/file-import.md](./features/file-import.md) — `.md`, `.txt`, `.docx` upload (<= 5 MB), magic-byte validation, legacy `.doc` rejection, inline base64 image notice
- [features/sharing-acl.md](./features/sharing-acl.md) — Owner/Editor/Viewer roles, Share dialog, `404` IDOR protection on private docs
- [features/export-markdown-pdf.md](./features/export-markdown-pdf.md) — `.md` download round-trip and Print-to-PDF trigger

Shared Playwright conventions:
- **Switch demo user:** Use the header account switcher (`[data-testid="account-switcher"]`) and click `[data-testid="switch-user-alice"]`, `[data-testid="switch-user-bob"]`, or `[data-testid="switch-user-carol"]`. For direct API assertions, call `POST /api/auth/switch` with `{ "userId": "alice|bob|carol" }` so the signed session cookie is set.
- **Wait for saves deterministically:** Wait for `PUT /api/documents/*` to return `200` (or `409`) and the save status indicator (`[data-testid="save-status"]` containing `All changes saved`) rather than using fixed sleeps.
- **Run full suite:** `make test` runs the complete Playwright E2E suite against Postgres.

## Evidence

Record concrete proof before calling verification done:

- Exact command run (`make check`, `make test`, `docker compose up --build`, or targeted `playwright test ...`) and exit code.
- Observed HTTP status codes for critical server invariants:
  - `200` on valid `PUT /api/documents/:id`
  - `409` on stale `version`
  - `404` when Carol requests Alice's private **Architecture Scratchpad** via `GET /api/documents/:id`
  - `400` / `413` on legacy `.doc`, invalid magic bytes, or > 5 MB import
- For UI changes: Playwright trace or screenshot of the rendered workspace, editor toolbar, conflict banner, and share dialog.
- For exports: captured `.md` download bytes verified to contain the edited heading and body text.

## Cleanup

1. Delete any temporary documents created during manual or exploratory browser runs through the API or UI, or reset the local Docker database volume with `docker compose down -v`.
2. Remove temporary test upload fixtures or downloaded `.md` files from `/tmp` or scratch folders.
3. Stop any background dev servers or Docker containers you started (`docker compose down` if verifying Docker Compose).
4. Leave seeded documents (**Q4 Product Launch Brief**, **Architecture Scratchpad**, **Engineering Incident Runbook**) in a valid, readable state when testing against a shared live deployment.
