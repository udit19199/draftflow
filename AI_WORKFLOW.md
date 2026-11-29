# AI-Native Workflow

This note documents how AI tools were set up, where they saved time, what AI output was corrected or rejected, and how the finished app was verified.

## 1. Tools & Skills Setup

- **Workspace orchestration:** Built in T3 Code with multi-agent orchestration across disjoint work slices, anchored by a root `AGENTS.md` holding the stack rules, API contract, ACL behavior, and verification commands.
- **Curated project skills (`.agents/skills/`):**
  - `ui-sdk` (from `vercel-labs/ui`) — component patterns for `@ui-sdk/react` and `@ui-sdk/core`
  - `vercel-react-best-practices` and `web-design-guidelines` (from `vercel-labs/agent-skills`) — React 19 / Next.js rendering rules and UI audit checks
  - `create-verification-skill` (from Cursor's `pstack` by Lauren Tan) — used to generate the project-local `verify-draftflow` skill in `.agents/skills/verify-draftflow/`
- **Intentional omissions:** Skipped unrelated community skills (such as Jane Street's `socratic-tutor`) so agent prompts stayed lean and focused on building and verifying DraftFlow.

## 2. Where AI Materially Sped Up Work

- **Parallel slice execution:** Split independent areas — `packages/shared` (types, ProseMirror validator, Markdown serializer), Bun + Hono API + Drizzle schema, Next.js + Tiptap UI, Docker/CI/Playwright setup, and root deliverables — so implementation moved in parallel without merge collisions.
- **Schema validator & serializer scaffolding:** Generated the recursive ProseMirror JSON allowlist validator and Markdown serializer quickly, leaving more time to audit edge cases instead of writing repetitive node switches by hand.
- **Architecture diagram generation:** Drafted the Excalidraw scene from structured system design notes, then exported and visually checked `./architecture-diagram.png` against the implemented components.

## 3. Concrete AI Output Changed or Rejected

1. **Fixed over-strict ProseMirror attribute validation:** Caught an AI-generated `hasOnlyKeys` check in `packages/shared/src/prosemirror.ts` that would have rejected Tiptap v3's `orderedList.attrs.type` and `link.attrs.class` attributes on save, breaking valid editor documents. Updated the allowlist to permit Tiptap v3's actual emitted attributes while keeping strict protocol and key checks.
2. **Rejected Render free-tier hosting:** An early deployment proposal picked Render's free tier, which sleeps idle services (~50 s cold start for a reviewer opening the link). Instead, we mounted the pure Hono app inside Next.js on Vercel backed by Neon Postgres for instant demo loads, while keeping multi-stage standalone Dockerfiles and `docker-compose.yml` for AWS ECS / DigitalOcean portability.
3. **Rejected unit-test boilerplate and `docs/` sprawl:** Cut redundant mocked unit tests and extra nested markdown docs in favor of real Playwright end-to-end tests against Postgres and the focused `verify-draftflow` feature maps.
4. **Rejected Colima workaround & HTTP-only Neon driver:** Used full Docker Desktop to verify `docker compose up --build` cleanly, and avoided `@neondatabase/serverless` HTTP-per-query transport in favor of pooled `postgres.js` (`prepare: false`) so the exact same Postgres driver runs in Docker Compose and on Vercel + Neon.
5. **Stripped non-Google-Docs UI clutter after screenshot inspection:** Rejected generated circular borders on toolbar buttons, duplicate top-right `Export .md` / `PDF` pill buttons crowding `Share`, a floating `"Owned by you"` pill, redundant `"Signed in as"` text, repeated preview snippets, and a clipped `Remove` button in the Share modal. Moved exports cleanly into the `File` menu and aligned the chrome directly with Google Docs.
6. **Replaced `sanitize-html` after live Vercel verification caught a Node 24 ESM crash:** `sanitize-html@2.18.2` worked on local Bun but threw `ERR_REQUIRE_ESM` (`htmlparser2@12`) on Vercel's Node 24 Lambda runtime. Dropped `sanitize-html` and tightened our `linkedom` DOM-to-ProseMirror allowlist walker to discard unsafe subtrees directly before `validateProseMirrorDoc()`, eliminating the broken dependency while keeping the exact same XSS boundary.

## 4. Verification of Correctness, UX & Reliability

- **Static checks (`make check`):** Strict TypeScript (`noImplicitAny`, `noUncheckedIndexedAccess`) and production build checks across all workspaces.
- **End-to-end Playwright suite (`make test`):** Runs 5 real browser tests against Postgres covering rich-text editing, 900 ms autosave persistence, `409 Conflict` detection and resolution, `.md`/`.txt`/`.docx` file import (and invalid fake `.docx` rejection), Owner/Editor/Viewer ACL boundaries including `404` IDOR protection, and `.md` export.
- **Container smoke test:** Verified full local stack build and runtime via `docker compose up -d --build` plus all 5 Playwright E2E tests passing against the running Docker stack.
- **Live environment verification:** Ran the full 5-test Playwright E2E suite directly against `https://draftflow-hazel.vercel.app` backed by live Neon Postgres (`5 passed`), then cleaned up temporary E2E documents so reviewers see the seeded workspace.
- **Visual inspection:** Inspected 1280×800 screenshots of the workspace home, formatted editor, Share dialog, and the exported Excalidraw diagram (`./architecture-diagram.png`) directly.
