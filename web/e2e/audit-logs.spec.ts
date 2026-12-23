import { expect, test } from '@playwright/test';
import { actAs, api, getSetting, ROLE_EMAILS, setSetting, uniqueValue, type AuditLogEntry } from './helpers';

test.describe('Audit Logs (admin)', () => {
  test.beforeEach(async ({ page }) => {
    await actAs(page, 'Admin');
  });

  test('is reachable from the Administration nav and shows the grid', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Logs', exact: true }).click();

    await expect(page).toHaveURL(/logs/);
    await expect(page.getByRole('tab', { name: 'Audit Logs' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Security Logs' })).toBeVisible();
    for (const header of ['When', 'User', 'Change', 'Record Type', 'Record ID', 'Field', 'Old Value', 'New Value']) {
      await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
    }
  });

  test('a settings change shows up as a new audit entry', async ({ page, request }) => {
    const original = await getSetting(request, 'EmailFrom');
    const next = uniqueValue('audit');
    try {
      await setSetting(request, original.id, next);

      await page.goto('/logs?tab=audit');

      const row = page.getByRole('row').filter({ hasText: next });
      await expect(row).toBeVisible();
      await expect(row).toContainText('AppSetting');
      await expect(row).toContainText('Modified');
      await expect(row).toContainText(ROLE_EMAILS.Admin);
    } finally {
      await setSetting(request, original.id, original.value);
    }
  });

  test('shows the standard grid toolbar (columns dropdown and CSV export)', async ({ page }) => {
    await page.goto('/logs?tab=audit');

    await expect(page.locator('input[role="combobox"][value*="columns shown"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
  });

  test('exports the visible rows as a CSV download', async ({ page }) => {
    await page.goto('/logs?tab=audit');
    await expect(page.getByRole('row').nth(1)).toBeVisible(); // wait for data

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);

    expect(download.suggestedFilename()).toBe('audit-logs.csv');
  });
});

test.describe('Audit Logs (non-admin)', () => {
  for (const role of ['FullAccess', 'Viewer'] as const) {
    test(`${role} can't see the nav item or open the page`, async ({ page }) => {
      await actAs(page, role);
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'Hotels' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Logs', exact: true })).toHaveCount(0);

      await page.goto('/logs?tab=audit');

      await expect(page.getByRole('tab', { name: 'Audit Logs' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Import Logs' })).toBeVisible();
    });

    test(`API rejects ${role} with 403`, async ({ request }) => {
      expect((await api(request, role).get('/audit-logs')).status()).toBe(403);
    });
  }
});

test.describe('Audit Logs API', () => {
  test('returns newest entries first and honours take', async ({ request }) => {
    const response = await api(request).get('/audit-logs?take=5');
    expect(response.status()).toBe(200);
    const entries = (await response.json()) as AuditLogEntry[];

    expect(entries.length).toBeLessThanOrEqual(5);
    const times = entries.map((e) => Date.parse(e.changedAtUtc + 'Z'));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  test('clamps a non-positive take to one entry', async ({ request }) => {
    const entries = (await (await api(request).get('/audit-logs?take=0')).json()) as AuditLogEntry[];
    expect(entries.length).toBeLessThanOrEqual(1);
  });
});
