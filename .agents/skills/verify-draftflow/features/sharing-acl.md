# Sharing, Role-Based ACL & IDOR Protection

## Sub-features

- One-click demo account switching (`alice`, `bob`, `carol`)
- Document list scoped strictly to owned + shared documents for the active user
- Role-based permissions enforced in SQL:
  - **Owner:** read, edit, delete, and manage shares (add, change role, remove)
  - **Editor:** read and edit; cannot delete or manage shares
  - **Viewer:** read-only; editor locked (`contenteditable="false"`), mutations rejected by API
- IDOR protection: unauthorized `GET`, `PATCH`, `DELETE`, or share endpoints return `404 Not Found` (never `403`, avoiding ID enumeration)

## How to get to it (user POV)

1. Start as Alice Chen (`alice`). Confirm **Q4 Product Launch Brief** and **Architecture Scratchpad** (private) appear in her dashboard; note the document ID of **Architecture Scratchpad**.
2. Open **Q4 Product Launch Brief**, click **Share**, and inspect Bob Patel (`Editor`) and Carol Kim (`Viewer`).
3. Switch to Carol Kim (`carol`) using the header account switcher:
   - **Architecture Scratchpad** does not appear in her list.
   - Navigating directly to `/docs/<scratchpad-id>` shows a not-found state (API returns `404`).
   - Opening **Q4 Product Launch Brief** renders read-only content with editing, Share, and Delete disabled or hidden.
4. Switch to Bob Patel (`bob`):
   - Can edit **Q4 Product Launch Brief** (`Editor`), cannot delete it or change sharing.
   - Owns **Engineering Incident Runbook** (shared with Alice as `Viewer`).

## Driving it with Playwright

1. **IDOR & private document isolation:**
   - As `alice`, fetch `GET /api/documents` with header `x-user-id: alice` to capture the `id` of **Architecture Scratchpad**.
   - As `carol` (via `request.get('/api/documents/' + scratchpadId, { headers: { 'x-user-id': 'carol' } })`), assert `response.status() === 404`.
   - Switch UI account via `[data-testid="account-switcher"]` to Carol Kim, navigate to `/docs/${scratchpadId}`, and assert the UI displays a not-found state without leaking title or body text.

2. **Viewer read-only enforcement:**
   - As Carol Kim, open **Q4 Product Launch Brief**.
   - Assert `.ProseMirror` has `contenteditable="false"` (or rejects typing without firing a successful `PATCH`).
   - Assert Share (`[data-testid="share-button"]`) and Delete buttons are absent or disabled.
   - Verify direct API write fails: `request.patch('/api/documents/' + briefId, { headers: { 'x-user-id': 'carol' }, data: { ... } })` returns `403` or `404` (never `200`).

3. **Owner share lifecycle:**
   - As Alice Chen, create a temporary document (or use a test doc), open `[data-testid="share-button"]` (`page.getByRole('button', { name: /share/i })`), and wait for `[data-testid="share-dialog"]` (`page.getByRole('dialog')`).
   - Grant Carol `Viewer` access -> switch to Carol -> verify document appears and is read-only.
   - Switch back to Alice -> upgrade Carol to `Editor` -> switch to Carol -> verify `.ProseMirror` becomes editable and saves.
   - Switch back to Alice -> revoke Carol's share -> verify `GET /api/documents/:id` as Carol returns `404`.

## Gotchas

- **Account switch reloads state:** Switching users in the header updates active user context and refetches `/api/documents`. Wait for the document list response before asserting which titles are visible.
- **404 vs 403 distinction:** Private/unshared documents MUST return `404` to hide existence. A Viewer who *can* read a document but attempts to `PATCH` or `DELETE` may receive `403` (known resource, insufficient role) — verify against the API contract in `ARCHITECTURE.md` and confirm the write is always rejected and the DB row stays unchanged.
- **Don't leave seeded shares broken:** If testing role changes on **Q4 Product Launch Brief**, restore Bob as `Editor` and Carol as `Viewer` afterward — or better, test share mutations on a freshly created document and delete it on cleanup.
