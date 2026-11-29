# File Import (.md, .txt, .docx)

## Sub-features

- Upload `.md`, `.txt`, and `.docx` files up to 5 MB to create a new formatted document
- Server-side magic-byte validation (`PK\x03\x04` ZIP signature required for `.docx`)
- Explicit rejection of legacy binary `.doc` files (OLE2 header `D0 CF 11 E0`) and spoofed extensions
- Size cap enforcement (> 5 MB rejected cleanly with a user-visible error)
- Strict allowlist DOM-to-ProseMirror normalization (`linkedom` allowlist walker -> `validateProseMirrorDoc()`) discarding scripts, styles, iframes, and event handlers
- Inline base64 images inside `.docx` files omitted on import with a user-facing notice

## How to get to it (user POV)

1. Open `/` as Alice Chen (`alice`) or Bob Patel (`bob`).
2. Click **Import** (or use the file upload trigger in the dashboard header/toolbar).
3. Choose a `.md`, `.txt`, or `.docx` file (<= 5 MB).
4. DraftFlow sends the file to `POST /api/documents/import`, redirects to the newly created `/docs/[id]`, and displays the converted rich text (plus an info banner/notice if inline `.docx` images were omitted).
5. Uploading an unsupported extension, legacy `.doc`, spoofed `.docx`, or file over 5 MB stays on `/` and shows a clear error banner/toast without crashing.

## Driving it with Playwright

1. **Valid `.md` and `.txt` imports:**
   - Locate the file input: `[data-testid="import-file-input"]` (fallback: `page.locator('input[type="file"]')`).
   - Upload an in-memory buffer via `setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Launch Plan\n\n- Item **one**\n- <script>alert(1)</script>safe\n') })`.
   - Wait for `POST /api/documents/import` to return `200`/`201` and URL to change to `/docs/*`.
   - Assert the heading `Launch Plan` and bold `one` render inside `.ProseMirror`, and assert no `<script>` tag exists in the DOM.

2. **Valid `.docx` import (and base64 image notice):**
   - Upload a real `.docx` fixture (starting with `PK\x03\x04`).
   - Assert `POST /api/documents/import` succeeds and parsed paragraphs/headings render in `.ProseMirror`.
   - When the fixture includes an embedded image, assert the UI displays a notice stating inline images were omitted and that no `data:image/` URI was stored in the document.

3. **Negative / security checks:**
   - **Legacy `.doc`:** Upload a buffer beginning with OLE2 magic bytes (`Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])`) named `legacy.doc` (and again renamed to `spoofed.docx`). Expect a `4xx` response from `POST /api/documents/import` and an error message in the UI (`page.getByRole('alert')`).
   - **Oversized file (> 5 MB):** Upload a 5.1 MB `.txt` buffer. Expect rejection (`413` or `400`) and a visible size-limit error.

## Gotchas

- **Hidden file input:** The `<input type="file">` is often visually hidden behind an **Import** button. Call `setInputFiles(...)` directly on `page.locator('input[type="file"]')` instead of clicking the button and fighting the OS file picker.
- **Spoofed `.docx` test:** Because the server checks magic bytes (`PK\x03\x04`), a plain text buffer named `fake.docx` will be rejected as invalid. Use a real minimal `.docx` fixture for the happy path and a plain/OLE2 buffer for the rejection path.
- **Notice persistence:** The omitted-image notice may be returned only in the import response or URL state; assert it immediately after redirect before reloading.
