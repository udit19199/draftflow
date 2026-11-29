import { expect, test, type Page } from '@playwright/test';

const SAVE_TIMEOUT = 12_000;

type DemoUser = 'alice' | 'bob' | 'carol';

const USER_NAMES: Record<DemoUser, string> = {
  alice: 'Alice Chen',
  bob: 'Bob Patel',
  carol: 'Carol Kim',
};

function extractDocId(url: string): string {
  const match = url.match(/\/docs\/([^/?#]+)/);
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

async function chooseSelectOption(
  page: Page,
  triggerLabel: string,
  optionName: string | RegExp,
): Promise<void> {
  await page.getByLabel(triggerLabel).click();
  await page.getByRole('option', { name: optionName }).first().click();
}

async function chooseTextStyle(page: Page, style: 'Normal text' | 'Heading 1' | 'Heading 2' | 'Heading 3'): Promise<void> {
  await chooseSelectOption(page, 'Text style', style);
  await expect(page.locator('.ProseMirror')).toBeFocused();
}

async function switchAccount(page: Page, user: DemoUser): Promise<void> {
  const switchResponse = page.waitForResponse(
    (res) => res.url().includes('/api/auth/switch') && res.request().method() === 'POST' && res.ok(),
  );
  await page.getByTestId('account-switcher').click();
  await page.getByTestId(`switch-user-${user}`).click();
  await switchResponse;
  await expect(page.getByTestId('account-switcher')).toContainText(USER_NAMES[user]);
}

async function createDocument(page: Page, title: string): Promise<string> {
  await page.goto('/');
  await page.getByTestId('new-doc-btn').click();
  await page.waitForURL(/\/docs\/[^/?#]+/);
  await expect(page.locator('.ProseMirror')).toBeVisible();

  const docId = extractDocId(page.url());
  const titleInput = page.getByTestId('doc-title-input');
  await expect(titleInput).toBeVisible();
  const renameResponse = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/documents/${docId}`) &&
      res.request().method() === 'PUT' &&
      res.ok(),
  );
  await titleInput.fill(title);
  await titleInput.blur();
  await renameResponse;
  await waitForSaved(page);

  return docId;
}

async function closeShareDialog(page: Page): Promise<void> {
  const dialog = page.getByTestId('share-dialog');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
}

async function setSharePermission(
  page: Page,
  user: Exclude<DemoUser, 'alice'>,
  role: 'viewer' | 'editor',
): Promise<void> {
  const userName = USER_NAMES[user];
  const roleLabel = role === 'editor' ? 'Editor' : 'Viewer';

  await page.getByTestId('share-btn').click();
  const dialog = page.getByTestId('share-dialog');
  await expect(dialog).toBeVisible();

  const existingRow = page.getByTestId(`share-row-${user}`);
  if (await existingRow.isVisible().catch(() => false)) {
    const updateResponse = page.waitForResponse(
      (res) =>
        res.url().includes('/shares/') &&
        res.request().method() === 'PATCH' &&
        res.ok(),
    );
    await page.getByLabel(`Role for ${userName}`).click();
    await page.getByRole('option', { name: roleLabel, exact: true }).first().click();
    await updateResponse;
  } else {
    await page.getByLabel('Select collaborator').click();
    await page.getByRole('option', { name: new RegExp(userName) }).first().click();

    if (role === 'viewer') {
      await page.getByLabel('Collaborator role').click();
      await page.getByRole('option', { name: 'Viewer', exact: true }).first().click();
    }

    const shareResponse = page.waitForResponse(
      (res) =>
        res.url().includes('/shares') &&
        res.request().method() === 'POST' &&
        res.ok(),
    );
    await page.getByTestId('confirm-share-btn').click();
    await shareResponse;
  }

  await closeShareDialog(page);
}

test.describe('DraftFlow E2E journeys', () => {
  test('1. Create, rich-text format, rename, and persist across reload', async ({ page }) => {
    const uniqueTitle = `Architecture Notes ${Date.now()}`;
    await createDocument(page, uniqueTitle);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    await chooseTextStyle(page, 'Heading 1');
    await page.keyboard.type('System Overview');
    await page.keyboard.press('Enter');

    const boldBtn = page.getByRole('button', { name: 'Bold', exact: true });
    const italicBtn = page.getByRole('button', { name: 'Italic', exact: true });
    const underlineBtn = page.getByRole('button', { name: 'Underline', exact: true });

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

    await page.getByRole('button', { name: 'Bulleted list', exact: true }).click();
    await page.keyboard.type('First checklist item');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Second checklist item');

    await waitForSaved(page);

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

    await page.waitForURL(/\/docs\/[^/?#]+/);
    const editor = page.locator('.ProseMirror');
    await expect(editor.locator('h1')).toContainText('Release Plan');
    await expect(editor.locator('strong')).toContainText('zero downtime');
    await expect(editor.locator('ul li').first()).toContainText('Run database migrations');

    await page.reload();
    await expect(editor.locator('h1')).toContainText('Release Plan');
    await expect(editor.locator('strong')).toContainText('zero downtime');
    await expect(editor.locator('ul li').first()).toContainText('Run database migrations');

    const fakeDocxBuffer = Buffer.from('not-a-valid-zip-or-docx-header', 'utf-8');
    const apiRes = await page.request.post('/api/documents/import', {
      multipart: {
        file: {
          name: 'corrupted.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: fakeDocxBuffer,
        },
        mode: 'create',
      },
    });
    expect(apiRes.status()).toBe(400);

    await page.goto('/');
    await page.getByTestId('open-import-btn').click();
    await page.getByTestId('import-file-input').setInputFiles({
      name: 'corrupted.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: fakeDocxBuffer,
    });
    await expect(page.getByTestId('import-dialog').getByRole('alert')).toBeVisible();
  });

  test('3. Sharing, account switching, and ACL enforcement', async ({ page }) => {
    const title = `Shared Spec ${Date.now()}`;
    const docId = await createDocument(page, title);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    const putPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/documents/${docId}`) &&
        res.request().method() === 'PUT' &&
        res.ok(),
    );
    await page.keyboard.type('Draft authored by Alice.');
    const putRes = await putPromise;
    const capturedPutPayload = putRes.request().postDataJSON() as Record<string, unknown>;
    await waitForSaved(page);

    await setSharePermission(page, 'bob', 'viewer');

    await switchAccount(page, 'bob');
    await page.goto('/');
    await page.getByTestId('scope-tab-shared').click();

    const sharedDocRow = page.getByTestId(`doc-row-${docId}`);
    await expect(sharedDocRow).toBeVisible();
    await expect(sharedDocRow).toContainText('Viewer');

    await sharedDocRow.getByRole('link', { name: title }).click();
    await page.waitForURL(new RegExp(`/docs/${docId}`));
    await expect(page.getByTestId('readonly-banner')).toBeVisible();

    const bobWriteRes = await page.request.put(`/api/documents/${docId}`, {
      data: capturedPutPayload,
    });
    expect(bobWriteRes.status()).toBe(403);

    await switchAccount(page, 'carol');
    const carolReadRes = await page.request.get(`/api/documents/${docId}`);
    expect(carolReadRes.status()).toBe(404);

    await switchAccount(page, 'alice');
    await page.goto(`/docs/${docId}`);
    await expect(editor).toBeVisible();
    await setSharePermission(page, 'bob', 'editor');

    await switchAccount(page, 'bob');
    await page.goto(`/docs/${docId}`);
    await expect(editor).toBeVisible();
    await expect(page.getByTestId('readonly-banner')).toBeHidden();

    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Updated by Bob.');
    await waitForSaved(page);

    await page.reload();
    await expect(editor).toContainText('Updated by Bob.');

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
    const currentVersion = Number(docRecord.version ?? lastPayload.version ?? 1);

    const outOfBandPayload: Record<string, unknown> = {
      ...lastPayload,
      title: `${title} (server)`,
      version: currentVersion,
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Latest server-side content.' }],
          },
        ],
      },
    };

    const bumpRes = await page.request.put(`/api/documents/${docId}`, {
      data: outOfBandPayload,
    });
    expect(bumpRes.status()).toBe(200);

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

    await page.getByRole('button', { name: 'Reload latest', exact: true }).click();
    await expect(conflictBanner).toBeHidden();
    await expect(editor).toContainText('Latest server-side content.');
  });

  test('5. Markdown export (.md)', async ({ page }) => {
    const title = `Export Doc ${Date.now()}`;
    const docId = await createDocument(page, title);

    const editor = page.locator('.ProseMirror');
    await editor.click();

    await chooseTextStyle(page, 'Heading 1');
    await page.keyboard.type('Export Heading');
    await page.keyboard.press('Enter');

    const boldBtn = page.getByRole('button', { name: 'Bold', exact: true });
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
