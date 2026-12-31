import { expect, test, type Page } from '@playwright/test';
import { actAs, api, getSetting, setSetting, uniqueValue } from './helpers';

// Each row shows the setting's friendly name; its edit button keeps the key in the accessible name. The SMTP and IMAP
// connection details and the PandaDoc and DocuSign credentials are in Key Vault, so they are not listed here.
const KNOWN_ROWS: [key: string, name: string][] = [
  ['DRResEmailTo', 'DR Reservation Email To'],
  ['DocumentSigningAmendmentTemplateId', 'PandaDoc Amendment Template'],
  ['DocumentSigningContractTemplateId', 'PandaDoc Contract Template'],
  ['DocumentSigningRecipientRole', 'PandaDoc Hotel Recipient Role'],
  ['PandaDocFieldMapping', 'PandaDoc Field Mapping'],
  ['DocumentSigningProvider', 'Signing Provider'],
  ['DocuSignContractTemplateId', 'DocuSign Contract Template'],
  ['DocuSignAmendmentTemplateId', 'DocuSign Amendment Template'],
  ['DocuSignRecipientRole', 'DocuSign Hotel Recipient Role'],
  ['DocuSignFieldMapping', 'DocuSign Field Mapping'],
  ['EmailFrom', 'Email From'],
  ['MailboxImportEnabled', 'Mailbox Import Enabled'],
  ['MailboxImportPollMinutes', 'Mailbox Import Poll Minutes'],
];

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
