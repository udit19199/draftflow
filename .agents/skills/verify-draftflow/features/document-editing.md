# Document Editing, Autosave & Conflict Resolution

## Sub-features

- Create a new blank document from the workspace dashboard
- Edit document title and rich-text body (headings, bold, italic, underline, strikethrough, inline code, bullet list, ordered list, task list, blockquote, code block, link, horizontal rule, undo/redo)
- Debounced 900 ms autosave with visible save status (`Saving...` -> `Saved`)
- Reload persistence from Postgres `JSONB` (ProseMirror JSON round-trip, including Tiptap v3 attributes such as `orderedList.attrs.type` and `link.attrs.class`)
- Page-unload flush via `fetch(..., { keepalive: true })`
- Optimistic concurrency control (`version` check returning `409 Conflict` with reload / overwrite resolution banner)
- Delete an owned document

## How to get to it (user POV)

1. Open `/` as Alice Chen (`alice`, default demo account).
2. Click **New Document** (or click **Q4 Product Launch Brief** from the document list) to navigate to `/docs/[id]`.
3. Edit the title input at the top of the editor and type into the Tiptap canvas, toggling formatting buttons in the toolbar.
4. Watch the save status badge transition from saving to saved after ~900 ms of idle time.
5. Reload the page and confirm the title, formatting, and ProseMirror structure remain intact.
6. To trigger a conflict, open the same shared document (**Q4 Product Launch Brief**) in two contexts — Alice in Context A and Bob in Context B — save an edit in Context A, then edit in Context B.

## Driving it with Playwright

1. **Create and edit:**
   - Navigate to `/` and click `[data-testid="new-document-btn"]` (fallback: `page.getByRole('button', { name: /new document/i })`).
   - Wait for URL `/docs/*`.
   - Fill `[data-testid="document-title-input"]` (fallback: `page.getByLabel(/document title|title/i)`).
   - Focus `[data-testid="editor-content"] .ProseMirror` (fallback: `page.locator('.ProseMirror')`) and type text.
   - Apply formatting via toolbar ARIA buttons (`page.getByRole('button', { name: /bold|heading|ordered list|task list|link/i })`).
   - Wait for the `PATCH /api/documents/*` response (`status() === 200`) and `[data-testid="save-status"]` to show `Saved`.
   - Call `await page.reload()` and assert both title and formatted HTML elements (`strong`, `ol`, `ul[data-type="taskList"]`, `a`) persist.

2. **Optimistic concurrency (`409 Conflict`):**
   - Create two browser contexts (`aliceCtx`, `bobCtx`) both navigated to **Q4 Product Launch Brief** (`/docs/[id]`).
   - Switch `bobCtx` to Bob Patel via `[data-testid="account-switcher"]`.
   - In `aliceCtx`, type a unique marker and wait for `PATCH /api/documents/*` -> `200`.
   - In `bobCtx` (still holding the older `version`), type a different marker and wait for `PATCH /api/documents/*` -> `409`.
   - Assert `[data-testid="conflict-banner"]` (fallback: `page.getByRole('alert')` mentioning conflict / newer version) appears.
   - Click the Reload / Keep Latest action and confirm Alice's saved text appears without page crash or silent overwrite.

3. **Delete cleanup:**
   - On a newly created test document, trigger Delete (`[data-testid="delete-document-btn"]` or `page.getByRole('button', { name: /delete/i })`), confirm if prompted, and verify redirect to `/` with the document removed.

## Gotchas

- **Debounce timing:** Autosave waits 900 ms after the last keystroke. Always attach `page.waitForResponse(r => r.url().includes('/api/documents/') && r.request().method() === 'PATCH')` *before* typing so fast CI runs never miss the response.
- **Tiptap v3 attributes:** Ordered lists emit `attrs.type` and links may emit `attrs.class`. If a `PATCH` returns `400`, check `packages/shared/src/prosemirror.ts` allowlist validation.
- **Strict DOM locators:** Prefer `page.locator('.ProseMirror')` for the editable surface and `getByRole('button', { name: ... })` for toolbar actions; inspect the live DOM if a `data-testid` differs.
- **Live demo preservation:** When verifying against a shared deployment, run edit/delete checks on a freshly created document rather than mutating Alice's seeded **Q4 Product Launch Brief** permanently.
