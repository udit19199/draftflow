# DraftFlow Feature Verification Maps

Pick the feature map matching your change, or run all four for a full regression pass.

| Feature Map | Routes | Core API Endpoints | Primary Accounts |
|---|---|---|---|
| [document-editing.md](./document-editing.md) | `/`, `/docs/[id]` | `POST /api/documents`, `GET /api/documents/:id`, `PATCH /api/documents/:id`, `DELETE /api/documents/:id` | `alice`, `bob` |
| [file-import.md](./file-import.md) | `/`, `/docs/[id]` | `POST /api/documents/import` | `alice`, `bob` |
| [sharing-acl.md](./sharing-acl.md) | `/`, `/docs/[id]` | `GET /api/documents/:id`, `GET/POST/PATCH/DELETE /api/documents/:id/shares` | `alice`, `bob`, `carol` |
| [export-markdown-pdf.md](./export-markdown-pdf.md) | `/docs/[id]` | `GET /api/documents/:id/export` (or client Markdown export) + `window.print()` | `alice`, `carol` |
