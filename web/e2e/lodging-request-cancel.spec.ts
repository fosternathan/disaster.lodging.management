import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { actAs, api, uniqueValue } from './helpers';

interface LodgingRequestRow {
  id: number; requestId: string; actionType: string; status: string; notes?: string | null;
  numberOfRooms: number; staffRequestNumber?: string | null; staffRoomsNeeded: number; staffAdaRoomsNeeded: number; staffConferenceRoomsNeeded: number;
}

/** A staff request on any existing Disaster Response (staff requests need no client). */
async function createStaffRequest(request: APIRequestContext, rooms: number, adaRooms: number, conferenceRooms = 0): Promise<LodgingRequestRow> {
  const all = await (await api(request).get('/lodging-requests')).json() as { disasterResponseId: number }[];
  expect(all.length, 'seed data should contain a Disaster Response').toBeGreaterThan(0);
  const response = await api(request).post('/lodging-requests', {
    disasterResponseId: all[0].disasterResponseId, clientId: null, requestorEmail: uniqueValue('cancel'),
    requestDate: new Date().toISOString().slice(0, 10), notes: null, hotelId: null, numberOfPeople: 0,
    needsAdaRoom: false, lengthOfStayDays: 3, staffRequestNumber: `E2E-${Date.now()}`,
    staffRoomsNeeded: rooms, staffAdaRoomsNeeded: adaRooms, staffConferenceRoomsNeeded: conferenceRooms,
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function amendmentsOf(request: APIRequestContext, original: LodgingRequestRow): Promise<LodgingRequestRow[]> {
  const all = await (await api(request).get('/lodging-requests')).json() as LodgingRequestRow[];
  return all.filter((r) => r.requestId.startsWith(`${original.requestId}-A`));
}

async function openCancelDialog(page: Page, requestId: string) {
  await page.goto('/lodging-requests');
  await page.getByRole('button', { name: 'Filter Request Id', exact: true }).click();
  await page.getByPlaceholder('Contains...').fill(requestId);
  await page.keyboard.press('Escape');
  await page.getByRole('row', { name: new RegExp(requestId) }).getByRole('button', { name: 'Cancel / Extend' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test.describe('Cancel a lodging request', () => {
  test.beforeEach(async ({ page }) => {
    await actAs(page, 'Admin');
  });

  test('staff request: submitting a cancellation creates the cancellation request and closes the dialog', async ({ page, request }) => {
    const original = await createStaffRequest(request, 3, 1, 2);
    await openCancelDialog(page, original.requestId);
    const dialog = page.getByRole('dialog');

    // Staff see their own room counts (no People count) and the dialog is pre-filled from the request.
    await expect(dialog.getByTestId('amend-summary')).toContainText('Staff beds needed: 3');
    await expect(dialog.getByTestId('amend-summary')).not.toContainText('People');

    await dialog.getByRole('radio', { name: 'Cancellation' }).check();
    await dialog.getByRole('spinbutton', { name: 'Rooms to Cancel', exact: true }).fill('2');
    await dialog.getByRole('spinbutton', { name: 'Conference Rooms to Cancel' }).fill('1');
    await dialog.getByLabel('Effective Date').fill('2026-12-01');
    await dialog.getByRole('textbox', { name: 'Notes' }).fill('Cancel one conference room');
    await dialog.getByRole('button', { name: 'Submit' }).click();

    // No error is shown; the new request opens and carries the rooms entered.
    // The Cancel or Extend dialog is still animating closed, so scope to the new request's dialog.
    const draft = page.getByRole('dialog', { name: `New Lodging Request (not saved) ${original.requestId}-A1` });
    await expect(draft).toBeVisible();
    // Nothing is saved until the draft is submitted.
    expect(await amendmentsOf(request, original)).toHaveLength(0);
    await draft.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const [created] = await amendmentsOf(request, original);
    expect(created.actionType).toBe('Cancellation');
    expect(created.numberOfRooms).toBe(2);
    expect(created.staffAdaRoomsNeeded).toBe(0);
    expect(created.staffConferenceRoomsNeeded).toBe(1);
    expect(created.notes).toBe('Cancel one conference room');
    // The original keeps its status; the cancellation is a separate request that stays New until a contract covers it.
    expect(created.status).toBe('New');
  });
});
