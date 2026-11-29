# DraftFlow Submission

## 1. Deliverables Inventory

| Item | Location / Link |
|---|---|
| Google Drive Submission Folder | https://drive.google.com/drive/folders/1nV3H3IH_toDIpbam3_K99QmwOjSTW8x6?usp=sharing |
| Live Deployment | https://draftflow-hazel.vercel.app |
| Public GitHub Repository | https://github.com/udit19199/draftflow |
| Architecture Diagram (interactive Excalidraw) | https://link.excalidraw.com/l/9pwrOc81bDT/7N6LuHq465f |
| Architecture Diagram (PNG) | `./architecture-diagram.png` |
| Walkthrough Video | https://www.loom.com/share/107da46c17d34f56b53619bfa8e37638 |
| Root Documentation | `README.md`, `ARCHITECTURE.md`, `AI_WORKFLOW.md`, `SUBMISSION.md` |
| Project Verification Skill | `.agents/skills/verify-draftflow/` |

## 2. Demo Accounts

Switch accounts anytime using the header dropdown (no login required):

| User | Email | ID | Seeded Documents & Roles |
|---|---|---|---|
| Alice Chen | `alice@ajaia.demo` | `alice` | Owns **Q4 Product Launch Brief** (Bob: Editor, Carol: Viewer) and **Architecture Scratchpad** (private) |
| Bob Patel | `bob@ajaia.demo` | `bob` | Owns **Engineering Incident Runbook** (Alice: Viewer); Editor on **Q4 Product Launch Brief** |
| Carol Kim | `carol@ajaia.demo` | `carol` | Viewer on **Q4 Product Launch Brief** |

## 3. Quick Reviewer Test Script (2 Minutes)

1. **Edit & autosave:** Open https://draftflow-hazel.vercel.app (starts as Alice Chen), open **Q4 Product Launch Brief**, edit text and apply formatting (heading, bold, list), wait for the save indicator to settle, and reload the page to verify persistence.
2. **Optimistic concurrency (`409 Conflict`):** Open **Q4 Product Launch Brief** in two browser tabs (Alice in Tab 1, switch to Bob in Tab 2). Save an edit in Tab 1, then type in Tab 2 to trigger the conflict banner and resolve it without silent data loss.
3. **ACL & IDOR enforcement:** Switch to Carol Kim. Open **Q4 Product Launch Brief** and verify the editor is read-only and Share/Delete actions are unavailable. Confirm Alice's private **Architecture Scratchpad** is absent from Carol's list and returns a `404` / not-found view if opened directly by URL.
4. **File import:** Switch to Alice or Bob and upload a `.md`, `.txt`, or `.docx` file (up to 5 MB) to create a formatted document. Try uploading a legacy `.doc` or unsupported file to verify server-side magic-byte rejection.
5. **Sharing & export:** As Alice, open the Share modal on a document you own, adjust collaborator access, then export the document to `.md` and test Print-to-PDF.

## 4. Scope Summary

### Working today
- Full rich-text editing (Tiptap / ProseMirror) backed by canonical ProseMirror JSON in Postgres `JSONB`
- 900 ms debounced autosave, `keepalive` unload flush, and `version`-checked `409 Conflict` resolution
- Relational Owner / Editor / Viewer ACL with SQL-enforced role checks and `404` IDOR protection
- Server-side `.md`, `.txt`, and `.docx` import (5 MB cap, magic-byte validation, legacy `.doc` rejection, inline base64 image notice)
- `.md` download export and Print-to-PDF support
- Zero-cold-start Vercel + Neon Postgres deployment plus full `docker compose up --build` portability
- Playwright E2E suite (`make test`) and strict TypeScript check (`make check`)

### Intentionally out of scope
- Real-time collaborative cursors / CRDT sync (Yjs)
- Version history timeline and diffs
- Inline comments and suggestions
- Production OAuth / SSO and email invitations for unregistered users

### Next 2–4 hours
1. Add a Hocuspocus (Yjs) WebSocket service seeded from the existing ProseMirror `JSONB` column for live cursors and simultaneous editing.
2. Add a `document_versions` snapshot table with a version history and restore drawer.
3. Add anchored inline comments using ProseMirror range marks.
4. Replace the demo switcher with OAuth authentication and pending email invites.
