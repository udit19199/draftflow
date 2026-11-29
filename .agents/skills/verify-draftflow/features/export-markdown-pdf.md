# Export to Markdown (.md) & Print-to-PDF

## Sub-features

- Export any accessible document (Owner, Editor, or Viewer) to a downloadable `.md` file
- Markdown serialization preserves headings, inline formatting (bold, italic, inline code, links), bullet/ordered/task lists, blockquotes, code blocks, and horizontal rules
- Print-to-PDF trigger (`window.print()`) with print-friendly styling that hides editor chrome (header, toolbar, sidebar)

## How to get to it (user POV)

1. Open any accessible document at `/docs/[id]` (for example, **Q4 Product Launch Brief** as Alice or Carol).
2. Click **Export Markdown** (or open the Export menu and select **Markdown (.md)**).
3. Browser downloads `<slugified-title>.md` containing the current document's Markdown representation.
4. Click **Print / Export PDF** (or **Print to PDF** in the Export menu) to open the browser print dialog formatted cleanly for paper/PDF without editing toolbars.

## Driving it with Playwright

1. **Markdown download verification:**
   - Navigate to `/docs/[id]` and wait for `.ProseMirror` content to load.
   - Listen for the download event before clicking:
     ```ts
     const [download] = await Promise.all([
       page.waitForEvent('download'),
       page.locator('[data-testid="export-markdown-btn"]').or(
         page.getByRole('button', { name: /export.*markdown|\.md/i })
       ).click(),
     ]);
     ```
   - Assert `download.suggestedFilename()` ends with `.md`.
   - Read the downloaded stream/path and assert expected Markdown syntax (for example `# ` headings, `**bold**`, `- ` list items, or `[text](url)` links) matches the document body and contains no raw HTML tags or `[object Object]`.

2. **Viewer export access:**
   - Switch to Carol Kim (`carol`), open **Q4 Product Launch Brief**, and verify she can still download `.md` even though editing is disabled.

3. **Print-to-PDF verification:**
   - Before clicking the Print button, spy on `window.print` via `await page.evaluate(() => { (window as any).__printed = false; window.print = () => { (window as any).__printed = true; }; })`.
   - Click `[data-testid="print-pdf-btn"]` (fallback: `page.getByRole('button', { name: /print|pdf/i })`).
   - Assert `await page.evaluate(() => (window as any).__printed)` is `true`.
   - Optionally emulate print media (`await page.emulateMedia({ media: 'print' })`) and assert the editor toolbar and header navigation are hidden (`not.toBeVisible()`) while `.ProseMirror` content remains visible.

## Gotchas

- **Export menu nesting:** If **Markdown (.md)** and **Print / PDF** live inside a dropdown menu (`Export`), click the `Export` trigger button first before clicking the menuitem (`getByRole('menuitem', { name: /markdown|pdf/i })`).
- **Stub `window.print()` in headless browsers:** Calling real `window.print()` can hang headless Chromium or open a modal dialog; always stub `window.print` before clicking the button, and use `page.emulateMedia({ media: 'print' })` (or `page.pdf()` in Chromium) to verify print layout.
- **Unsaved edits before export:** Wait for autosave (`Saved`) before calling a server-backed export endpoint so the downloaded `.md` reflects the latest keystrokes.
