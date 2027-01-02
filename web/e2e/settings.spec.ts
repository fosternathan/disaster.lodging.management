import { expect, test, type Page } from '@playwright/test';
import { actAs, api, getSetting, setSetting, uniqueValue } from './helpers';

// Each row shows the setting's friendly name; its edit button keeps the key in the accessible name. The SMTP and IMAP
// connection details are in Key Vault, so they are not listed here.
const KNOWN_ROWS: [key: string, name: string][] = [
  ['DRResEmailTo', 'DR Reservation Email To'],
  ['DocumentSigningProvider', 'Signing Provider'],
  ['EmailFrom', 'Email From'],
  ['MailboxImportEnabled', 'Mailbox Import Enabled'],
  ['MailboxImportPollMinutes', 'Mailbox Import Poll Minutes'],
];

// Edited under Signing Provider, and shown only while their tool is the one chosen there.
const SIGNING_ROWS: Record<'PandaDoc' | 'DocuSign', string[]> = {
  PandaDoc: ['PandaDoc API Key', 'PandaDoc Hotel Recipient Role'],
  DocuSign: ['DocuSign Integration Key', 'DocuSign User ID', 'DocuSign Account ID', 'DocuSign Private Key', 'DocuSign Hotel Recipient Role'],
};

const editor = (page: Page, key: string) => page.getByRole('region', { name: `Edit ${key}` });

test.describe('Settings (admin)', () => {
  test.beforeEach(async ({ page }) => {
    await actAs(page, 'Admin');
    await page.goto('/settings');
  });

  test('shows only the settings table with every known key as plain text', async ({ page }) => {
    await expect(page.getByText('Application Settings')).toBeVisible();
    for (const [key, name] of KNOWN_ROWS) {
      await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: `Edit ${key}`, exact: true })).toBeVisible();
    }
    // The old Environment / Roles / Feature Flag cards were removed, and no editor is open yet.
    await expect(page.getByText('Roles', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Disaster Response Feature Flags')).toHaveCount(0);
    await expect(page.getByRole('region', { name: /^Edit / })).toHaveCount(0);
  });

  test('the signing provider shows the chosen tool\'s settings below it and saves both together', async ({ page, request }) => {
    const provider = await getSetting(request, 'DocumentSigningProvider');
    const user = await getSetting(request, 'DocuSignUserId');
    const nextUser = `e2e-${Date.now()}`;
    const panel = editor(page, 'DocumentSigningProvider');
    const expectOnly = async (shown: 'PandaDoc' | 'DocuSign', hidden: 'PandaDoc' | 'DocuSign') => {
      for (const name of SIGNING_ROWS[shown]) await expect(panel.getByLabel(name, { exact: true })).toBeVisible();
      for (const name of SIGNING_ROWS[hidden]) await expect(panel.getByLabel(name, { exact: true })).toHaveCount(0);
    };
    try {
      await setSetting(request, provider.id, 'PandaDoc');
      await page.reload();
      await expect(page.getByRole('cell', { name: 'Signing Provider', exact: true })).toBeVisible();
      for (const name of [...SIGNING_ROWS.PandaDoc, ...SIGNING_ROWS.DocuSign]) await expect(page.getByRole('cell', { name, exact: true })).toHaveCount(0);

      await page.getByRole('button', { name: 'Edit DocumentSigningProvider' }).click();
      await expectOnly('PandaDoc', 'DocuSign');
      await panel.getByRole('combobox', { name: 'Signing Provider' }).click();
      await page.getByRole('option', { name: 'DocuSign' }).click();
      await expectOnly('DocuSign', 'PandaDoc');

      await panel.getByRole('textbox', { name: 'DocuSign User ID' }).fill(nextUser);
      await panel.getByRole('button', { name: 'Save' }).click();
      await expect(panel.getByText('Saved.', { exact: true })).toBeVisible(); // stays open for the templates

      expect((await getSetting(request, 'DocumentSigningProvider')).value).toBe('DocuSign');
      expect((await getSetting(request, 'DocuSignUserId')).value).toBe(nextUser);
    } finally {
      await setSetting(request, user.id, user.value);
      await setSetting(request, provider.id, provider.value || 'PandaDoc');
    }
  });

  test('a saved API key is never sent back to the browser', async ({ page, request }) => {
    const key = await getSetting(request, 'PandaDocApiKey');
    test.skip(key.value !== '', 'a real key is saved here');
    const panel = editor(page, 'DocumentSigningProvider');
    try {
      await setSetting(request, (await getSetting(request, 'DocumentSigningProvider')).id, 'PandaDoc');
      await page.reload();
      await page.getByRole('button', { name: 'Edit DocumentSigningProvider' }).click();
      await panel.getByLabel('PandaDoc API Key', { exact: true }).fill('e2e-not-a-real-key');
      await panel.getByRole('button', { name: 'Save' }).click();
      await expect(panel.getByText('Saved.', { exact: true })).toBeVisible();

      expect((await getSetting(request, 'PandaDocApiKey')).value).not.toContain('e2e');
      await expect(panel.getByLabel('PandaDoc API Key', { exact: true })).toHaveValue('');
      await expect(panel.getByRole('button', { name: 'Remove the saved PandaDoc API Key' })).toBeVisible();
    } finally {
      await setSetting(request, key.id, '');
    }
  });

  test('a contract template is added from the signing tool, mapped, edited and deleted', async ({ page }) => {
    // The signing tool itself is not reachable from the tests, so only its template list and fields are stood in for.
    await page.route('**/api/signing/templates?*', (route) => route.fulfill({ json: [{ id: 'e2e-tpl', name: 'E2E template' }] }));
    await page.route('**/api/signing/templates/e2e-tpl/fields?*', (route) => route.fulfill({ json: [
      { name: 'Lodging Property', type: 'text', role: null, fillable: true, hasDefault: false, options: null, appValue: null },
      { name: 'Start Date', type: 'token', role: null, fillable: true, hasDefault: false, options: null, appValue: 'Contract.StartDate' },
    ] }));
    await page.getByRole('button', { name: 'Edit DocumentSigningProvider' }).click();
    await page.getByRole('button', { name: 'Add template' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Template', exact: true }).click();
    await page.getByRole('option', { name: 'E2E template' }).click();
    await dialog.getByRole('combobox', { name: 'Used for' }).click();
    await page.getByRole('option', { name: 'Extension' }).click();
    await expect(dialog.getByRole('combobox', { name: 'System field for Start Date' })).toHaveValue('Automatic (Contract: Start date)');
    await dialog.getByRole('combobox', { name: 'System field for Lodging Property' }).click();
    await page.keyboard.type('name'); // in the middle of the label
    await page.getByRole('option', { name: 'Hotel name' }).click();
    await dialog.getByRole('button', { name: 'Save template' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Edit template E2E template' }).last().click();
    await expect(dialog.getByRole('combobox', { name: 'System field for Lodging Property' })).toHaveValue('Hotel: Hotel name');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Delete template E2E template' }).last().click();
    await dialog.getByRole('button', { name: 'Delete template' }).click();
    await expect(dialog).toBeHidden();
  });

  test('search narrows the table by key', async ({ page }) => {
    await expect(page.getByRole('cell', { name: 'Email From', exact: true })).toBeVisible();

    await page.getByRole('textbox', { name: 'Search table' }).fill('mailbox');

    await expect(page.getByRole('cell', { name: 'Mailbox Import Enabled', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Email From', exact: true })).toHaveCount(0);
  });

  test('the edit icon opens the editor below the grid, pre-filled with the current value', async ({ page, request }) => {
    const current = await getSetting(request, 'EmailFrom');

    await page.getByRole('button', { name: 'Edit EmailFrom' }).click();

    const panel = editor(page, 'EmailFrom');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('textbox', { name: 'Value' })).toHaveValue(current.value);
    const gridBox = await page.getByRole('table', { name: 'Application settings' }).boundingBox();
    const panelBox = await panel.boundingBox();
    expect(panelBox!.y).toBeGreaterThan(gridBox!.y + gridBox!.height - 1); // below, not overlaying
  });

  test('saving a new value closes the editor and persists across a reload', async ({ page, request }) => {
    const original = await getSetting(request, 'EmailFrom');
    const next = uniqueValue('from');
    try {
      await page.getByRole('button', { name: 'Edit EmailFrom' }).click();
      await editor(page, 'EmailFrom').getByRole('textbox', { name: 'Value' }).fill(next);
      await editor(page, 'EmailFrom').getByRole('button', { name: 'Save' }).click();

      await expect(editor(page, 'EmailFrom')).toBeHidden();
      await expect(page.getByRole('cell', { name: next })).toBeVisible();

      await page.reload();
      await expect(page.getByRole('cell', { name: next })).toBeVisible();
    } finally {
      await setSetting(request, original.id, original.value);
    }
  });

  test('cancel closes the editor and leaves the value unchanged', async ({ page, request }) => {
    const before = await getSetting(request, 'DRResEmailTo');

    await page.getByRole('button', { name: 'Edit DRResEmailTo' }).click();
    await editor(page, 'DRResEmailTo').getByRole('textbox', { name: 'Value' }).fill('should-not-be-saved');
    await editor(page, 'DRResEmailTo').getByRole('button', { name: 'Cancel' }).click();

    await expect(editor(page, 'DRResEmailTo')).toBeHidden();
    expect((await getSetting(request, 'DRResEmailTo')).value).toBe(before.value);
  });

  test('clicking another row\'s edit icon switches the editor to that setting', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit EmailFrom' }).click();
    await page.getByRole('button', { name: 'Edit DRResEmailTo' }).click();

    await expect(editor(page, 'DRResEmailTo')).toBeVisible();
    await expect(editor(page, 'EmailFrom')).toHaveCount(0);
  });
});

test.describe('Settings (non-admin)', () => {
  for (const role of ['FullAccess', 'Viewer'] as const) {
    test(`${role} can't see the nav item or open the page`, async ({ page }) => {
      await actAs(page, role);
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'Hotels' })).toBeVisible(); // shell has loaded
      await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);

      await page.goto('/settings');

      await expect(page.getByText('Admin access required')).toBeVisible();
      await expect(page.getByText('Application Settings')).toHaveCount(0);
    });

    test(`API rejects ${role} with 403`, async ({ request }) => {
      expect((await api(request, role).get('/settings')).status()).toBe(403);
      expect((await api(request, role).put('/settings/1', { value: 'x' })).status()).toBe(403);
    });
  }
});
