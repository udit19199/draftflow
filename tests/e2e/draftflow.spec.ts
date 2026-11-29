import { expect, test, type Page } from '@playwright/test';

const SAVE_TIMEOUT = 12_000;

function extractDocId(url: string): string {
  const match = url.match(/\/documents\/([^/?#]+)/);
  if (!match) {
    throw new Error(`Could not extract document ID from URL: ${url}`);
  }
  return match[1];
}

async function waitForSaved(page: Page): Promise<void> {
  await expect(page.getByTestId('save-status')).toContainText('All changes saved', {
    timeout: SAVE_TIMEOUT,
  });
}

async function switchAccount(page: Page, user: 'alice' | 'bob' | 'carol'): Promise<void> {
  await page.getByTestId('account-switcher').click();
  await page.getByTestId(`switch-user-${user}`).click();
  await page.waitForLoadState('networkidle');
}

async function createDocument(page: Page, title: string): Promise<string> {
  await page.goto('/');
  await page.getByTestId('new-doc-btn').click();
  await page.waitForURL(/\/documents\/[^/?#]+/);
  await expect(page.locator('.ProseMirror')).toBeVisible();

  const titleInput = page.getByTestId('doc-title-input');
  await expect(titleInput).toBeVisible();
  await titleInput.fill(title);
  await titleInput.blur();

  return extractDocId(page.url());
}

async function setSharePermission(
  page: Page,
  recipientEmail: string,
  recipientName: string,
  role: 'viewer' | 'editor',
): Promise<void> {
  await page.getByTestId('share-btn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // If the recipient already has a row with a role select, update it in place.
  const existingRow = dialog
    .locator('li, tr, [data-testid^="share-row"]')
    .filter({ hasText: new RegExp(`${recipientName}|${recipientEmail}`, 'i') })
    .first();

  if (await existingRow.isVisible().catch(() => false)) {
    const rowRoleSelect = existingRow.locator('select').first();
    if (await rowRoleSelect.isVisible().catch(() => false)) {
      const responsePromise = page
        .waitForResponse(
          (res) =>
            res.url().includes('/shares') &&
            ['POST', 'PUT', 'PATCH'].includes(res.request().method()) &&
            res.ok(),
        )
        .catch(() => null);
      await rowRoleSelect.selectOption(role);
      await responsePromise;
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      return;
    }
  }

  // Otherwise fill the share form (supports either email input or user select).
  const emailInput = dialog
    .locator('input[type="email"], input[placeholder*="email" i], input[name*="email" i]')
    .first();
  if (await emailInput.isVisible().catch(() => false)) {
    await emailInput.fill(recipientEmail);
  } else {
    const userSelect = dialog.locator('select').first();
    const options = await userSelect.locator('option').all();
    for (const option of options) {
      const label = (await option.textContent()) ?? '';
      const value = (await option.getAttribute('value')) ?? '';
      if (
        label.toLowerCase().includes(recipientName.toLowerCase()) ||
        label.toLowerCase().includes(recipientEmail.toLowerCase()) ||
        value.toLowerCase().includes(recipientName.toLowerCase())
      ) {
        await userSelect.selectOption(value);
        break;
      }
    }
  }

  const roleSelect = dialog.locator('select').last();
  if (await roleSelect.isVisible().catch(() => false)) {
    await roleSelect.selectOption(role);
  }

  const submitBtn = dialog.getByRole('button', { name: /share|add|grant|invite|save/i }).first();
  const shareResponse = page.waitForResponse(
    (res) =>
      res.url().includes('/shares') &&
      ['POST', 'PUT', 'PATCH'].includes(res.request().method()) &&
      res.ok(),
  );
  await submitBtn.click();
  await shareResponse;

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test.describe('DraftFlow E2E journeys', () => {
  test('1. Create, rich-text format, rename, and persist across reload', async ({ page }) => {
    const uniqueTitle = `Architecture Notes ${Date.now()}`;
    await createDocument(page, uniqueTitle);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    // Heading 1
    await page.getByRole('button', { name: /heading 1|^h1$/i }).first().click();
    await page.keyboard.type('System Overview');
    await page.keyboard.press('Enter');

    // Bold, Italic, Underline
    const boldBtn = page.getByRole('button', { name: /^bold$|bold/i }).first();
    const italicBtn = page.getByRole('button', { name: /^italic$|italic/i }).first();
    const underlineBtn = page.getByRole('button', { name: /^underline$|underline/i }).first();

    await boldBtn.click();
    await page.keyboard.type('Bold phrase');
    await boldBtn.click();
    await page.keyboard.type(' ');

    await italicBtn.click();
    await page.keyboard.type('Italic phrase');
    await italicBtn.click();
    await page.keyboard.type(' ');

    await underlineBtn.click();
    await page.keyboard.type('Underlined phrase');
    await underlineBtn.click();
    await page.keyboard.press('Enter');

    // Bulleted list
    await page.getByRole('button', { name: /bullet/i }).first().click();
    await page.keyboard.type('First checklist item');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Second checklist item');

    await waitForSaved(page);

    // Reload and verify persistence
    await page.reload();
    await expect(page.getByTestId('doc-title-input')).toHaveValue(uniqueTitle);
    await expect(editor.locator('h1')).toContainText('System Overview');
    await expect(editor.locator('strong')).toContainText('Bold phrase');
    await expect(editor.locator('em')).toContainText('Italic phrase');
    await expect(editor.locator('u')).toContainText('Underlined phrase');
    await expect(editor.locator('ul li').first()).toContainText('First checklist item');
    await expect(editor.locator('ul li').nth(1)).toContainText('Second checklist item');
  });

  test('2. File upload (.md import + invalid fake .docx rejection)', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('open-import-btn').click();

    const markdownBuffer = Buffer.from(
      [
        '# Release Plan',
        '',
        'Deploy with **zero downtime** across services.',
        '',
        '- Run database migrations',
        '- Verify health endpoints',
      ].join('\n'),
      'utf-8',
    );

    await page.getByTestId('import-file-input').setInputFiles({
      name: 'release-plan.md',
      mimeType: 'text/markdown',
      buffer: markdownBuffer,
    });

    await page.waitForURL(/\/documents\/[^/?#]+/);
    const editor = page.locator('.ProseMirror');
    await expect(editor.locator('h1')).toContainText('Release Plan');
    await expect(editor.locator('strong')).toContainText('zero downtime');
    await expect(editor.locator('ul li').first()).toContainText('Run database migrations');

    // Verify imported document persists across reload
    await page.reload();
    await expect(editor.locator('h1')).toContainText('Release Plan');
    await expect(editor.locator('strong')).toContainText('zero downtime');
    await expect(editor.locator('ul li').first()).toContainText('Run database migrations');

    // Invalid fake .docx (wrong magic bytes) must be rejected with 400 by API
    const fakeDocxBuffer = Buffer.from('not-a-valid-zip-or-docx-header', 'utf-8');
    const apiRes = await page.request.post('/api/documents/import', {
      multipart: {
        file: {
          name: 'corrupted.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: fakeDocxBuffer,
        },
      },
    });
    expect(apiRes.status()).toBe(400);

    // Invalid fake .docx must also display an error alert in the UI
    await page.goto('/');
    await page.getByTestId('open-import-btn').click();
    await page.getByTestId('import-file-input').setInputFiles({
      name: 'corrupted.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: fakeDocxBuffer,
    });
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('3. Sharing, account switching, and ACL enforcement', async ({ page }) => {
    const title = `Shared Spec ${Date.now()}`;
    const docId = await createDocument(page, title);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    let capturedPutPayload: Record<string, unknown> | null = null;
    const putPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/documents/${docId}`) &&
        res.request().method() === 'PUT' &&
        res.ok(),
    );
    await page.keyboard.type('Draft authored by Alice.');
    const putRes = await putPromise;
    capturedPutPayload = putRes.request().postDataJSON() as Record<string, unknown>;
    await waitForSaved(page);

    // Share with Bob as Viewer
    await setSharePermission(page, 'bob@draftflow.dev', 'Bob', 'viewer');

    // Switch to Bob and confirm doc appears under "Shared with me" with Viewer badge
    await switchAccount(page, 'bob');
    await page.goto('/');
    const sharedTab = page
      .getByRole('tab', { name: /shared with me/i })
      .or(page.getByRole('button', { name: /shared with me/i }))
      .first();
    await sharedTab.click();

    const sharedDocRow = page
      .locator('a, li, tr, article, [data-testid^="doc-card"], [data-testid^="doc-row"]')
      .filter({ hasText: title })
      .first();
    await expect(sharedDocRow).toBeVisible();
    await expect(sharedDocRow).toContainText(/viewer/i);

    await sharedDocRow.click();
    await page.waitForURL(new RegExp(`/documents/${docId}`));
    await expect(page.getByTestId('readonly-banner')).toBeVisible();

    // API must reject Bob's PUT with 403
    const bobWriteRes = await page.request.put(`/api/documents/${docId}`, {
      data: capturedPutPayload ?? {
        title,
        content: { type: 'doc', content: [] },
        version: 1,
      },
    });
    expect(bobWriteRes.status()).toBe(403);

    // Switch to Carol and verify IDOR-safe 404
    await switchAccount(page, 'carol');
    const carolReadRes = await page.request.get(`/api/documents/${docId}`);
    expect(carolReadRes.status()).toBe(404);

    // Switch back to Alice and upgrade Bob to Editor
    await switchAccount(page, 'alice');
    await page.goto(`/documents/${docId}`);
    await expect(editor).toBeVisible();
    await setSharePermission(page, 'bob@draftflow.dev', 'Bob', 'editor');

    // Switch to Bob and verify Bob can edit and save
    await switchAccount(page, 'bob');
    await page.goto(`/documents/${docId}`);
    await expect(editor).toBeVisible();
    await expect(page.getByTestId('readonly-banner')).toBeHidden();

    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Updated by Bob.');
    await waitForSaved(page);

    await page.reload();
    await expect(editor).toContainText('Updated by Bob.');

    // Restore default Alice session for subsequent tests
    await switchAccount(page, 'alice');
  });

  test('4. Optimistic concurrency conflict (409) and reload resolution', async ({ page }) => {
    const title = `Concurrency Doc ${Date.now()}`;
    const docId = await createDocument(page, title);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    const initialSavePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/documents/${docId}`) &&
        res.request().method() === 'PUT' &&
        res.ok(),
    );
    await page.keyboard.type('Initial baseline text.');
    const initialSaveRes = await initialSavePromise;
    await waitForSaved(page);

    const lastPayload = initialSaveRes.request().postDataJSON() as Record<string, unknown>;
    const savedBody = (await initialSaveRes.json()) as Record<string, unknown>;
    const docRecord = (savedBody.document ?? savedBody) as Record<string, unknown>;
    const currentVersion = Number(docRecord.version ?? lastPayload.version ?? lastPayload.expectedVersion ?? 1);

    // Issue an out-of-band PUT bumping the server version
    const outOfBandPayload: Record<string, unknown> = {
      ...lastPayload,
      title: `${title} (server)`,
    };
    if ('expectedVersion' in outOfBandPayload) {
      outOfBandPayload.expectedVersion = currentVersion;
    } else if ('version' in outOfBandPayload) {
      outOfBandPayload.version = currentVersion;
    } else {
      outOfBandPayload.version = currentVersion;
    }

    const updatedDocContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Latest server-side content.' }],
        },
      ],
    };
    if ('contentJson' in outOfBandPayload) {
      outOfBandPayload.contentJson = updatedDocContent;
    } else {
      outOfBandPayload.content = updatedDocContent;
    }

    const bumpRes = await page.request.put(`/api/documents/${docId}`, {
      data: outOfBandPayload,
    });
    expect(bumpRes.status()).toBe(200);

    // Trigger autosave from stale browser state and expect 409 conflict banner
    const conflictPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/documents/${docId}`) &&
        res.request().method() === 'PUT' &&
        res.status() === 409,
    );
    await editor.click();
    await page.keyboard.type(' Local stale edit.');
    await conflictPromise;

    const conflictBanner = page.getByTestId('conflict-banner');
    await expect(conflictBanner).toBeVisible();

    // Resolve cleanly by clicking "Reload latest"
    await page.getByRole('button', { name: /reload latest/i }).click();
    await expect(conflictBanner).toBeHidden();
    await expect(editor).toContainText('Latest server-side content.');
  });

  test('5. Markdown export (.md)', async ({ page }) => {
    const title = `Export Doc ${Date.now()}`;
    const docId = await createDocument(page, title);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    await page.getByRole('button', { name: /heading 1|^h1$/i }).first().click();
    await page.keyboard.type('Export Heading');
    await page.keyboard.press('Enter');

    const boldBtn = page.getByRole('button', { name: /^bold$|bold/i }).first();
    await boldBtn.click();
    await page.keyboard.type('Export Bold');
    await boldBtn.click();

    await waitForSaved(page);

    const exportRes = await page.request.get(`/api/documents/${docId}/export?format=md`);
    expect(exportRes.status()).toBe(200);

    const contentType = exportRes.headers()['content-type'] ?? '';
    expect(contentType).toContain('text/markdown');

    const disposition = exportRes.headers()['content-disposition'] ?? '';
    expect(disposition.toLowerCase()).toContain('attachment');
    expect(disposition.toLowerCase()).toContain('.md');

    const markdown = await exportRes.text();
    expect(markdown).toContain('# Export Heading');
    expect(markdown).toContain('**Export Bold**');
  });
});
