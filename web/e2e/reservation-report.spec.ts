import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

interface Created { id: number; contractId: number; version: number; hotelId: number }
interface ReportRow { hotelName: string; singles: number; doubles: number; adas: number }
interface Report {
  id: number; contractId: number; droNumber: string; startDate: string; nights: number;
  hotels: ReportRow[]; totals: { singles: number; doubles: number; adas: number; confs: number };
}

const stamp = Date.now();

async function createHotel(request: APIRequestContext, name: string): Promise<number> {
  const response = await api(request).post('/hotels', {
    name, addressLine1: '1 Main St', addressLine2: null, city: 'Tampa', stateCode: 'FL', zipCode: '33602',
    contactName: null, contactPhone: null, contactEmail: null, arePetsAllowed: false, notes: null,
    defaultSingleRoomCount: 0, defaultDoubleRoomCount: 0, defaultAdaRoomCount: 0, defaultConferenceRoomCount: 0,
    defaultPaymentMethod: null, defaultCancellationPolicy: null,
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

async function createContract(request: APIRequestContext, drId: number, hotelId: number, singles: number, doubles: number, start: string, end: string, extra: Record<string, unknown> = {}): Promise<Created> {
  const response = await api(request).post('/contracts', {
    disasterResponseId: drId, hotelId, reservationType: 'Client', startDate: start, endDate: end,
    singleRoomCount: singles, doubleRoomCount: doubles, adaRoomCount: 0, conferenceRoomCount: 0,
    singleRoomRate: 99, doubleRoomRate: 120, adaRoomRate: 0, conferenceRoomRate: 0,
    cancellationPolicy: 'Hours48', paymentMethod: 'DirectBill', cardLastFour: null, cardFundedAmount: null,
    dailyPetFee: 0, oneTimePetFee: 0, dailyParkingFee: 0, arePetsAllowed: false, dailyTaxRate: 0, notes: null, ...extra,
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

/**
 * The contracts list starts on Active only. The seeded contracts' dates are fixed, so also show Inactive and Archived.
 * Also checks the default: Active is the only availability selected until we change it.
 */
async function openContractsShowingAllAvailabilities(page: Page) {
  await page.goto('/contracts');
  const availability = page.locator('input[role="combobox"][value="Active"]');
  await expect(availability).toBeVisible();
  await availability.click();
  await page.getByRole('menuitemcheckbox', { name: 'Inactive' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Archived' }).click();
  await page.keyboard.press('Escape');
}

/** A fresh Open Disaster Response with a random DR number. */
async function createDisasterResponse(request: APIRequestContext): Promise<{ id: number }> {
  // DR number + fiscal year must be unique, so pick a random number and retry on the (unlikely) clash.
  let drResponse;
  for (let attempt = 0; attempt < 5; attempt++) {
    drResponse = await api(request).post('/disaster-responses', {
      name: `E2E Report ${stamp}`, drNumber: 1000 + Math.floor(Math.random() * 8000), fiscalYear: 26, status: 'Open',
    });
    if (drResponse.status() !== 409) break;
  }
  expect(drResponse!.status(), await drResponse!.text()).toBe(201);
  const dr = await drResponse!.json() as { id: number };
  return dr;
}

/** A fresh Disaster Response with two contracts at two different hotels. */
async function seedDrWithTwoContracts(request: APIRequestContext) {
  const dr = await createDisasterResponse(request);
  const first = await createContract(request, dr.id, await createHotel(request, `E2E Seaside ${stamp}`), 4, 2, '2026-11-01', '2026-11-06');
  const second = await createContract(request, dr.id, await createHotel(request, `E2E Bayview ${stamp}`), 3, 0, '2026-10-30', '2026-11-09');
  return { dr, first, second };
}

/** A staff Lodging Request (it has a VCN) attached to the contract. Returns its request id and VCN. */
async function attachStaffRequest(request: APIRequestContext, drId: number, contract: Created, vcn: string): Promise<string> {
  const created = await api(request).post('/lodging-requests', {
    disasterResponseId: drId, clientId: null, requestorEmail: 'e2e@example.org', requestDate: '2026-11-01', notes: null,
    hotelId: contract.hotelId, numberOfPeople: 0, needsAdaRoom: false, lengthOfStayDays: 3,
    staffRequestNumber: vcn, staffRoomsNeeded: 2, staffAdaRoomsNeeded: 0,
  });
  expect(created.status(), await created.text()).toBe(201);
  const lodgingRequest = await created.json() as { id: number; requestId: string };
  const attach = await api(request).put(`/contracts/${contract.id}/lodging-requests`, { lodgingRequestIds: [lodgingRequest.id] });
  expect(attach.status(), await attach.text()).toBe(200);
  return lodgingRequest.requestId;
}

test.describe('Reservation report', () => {
  test('API returns only the contract passed in, even when the DR has another contract (a hotel move)', async ({ request }) => {
    const { first, second } = await seedDrWithTwoContracts(request);

    const secondReport = await (await api(request).get(`/contracts/${second.id}/reservation-report`)).json() as Report;
    expect(secondReport.id).toBe(second.id);
    expect(secondReport.hotels.map((h) => h.hotelName)).toEqual([`E2E Bayview ${stamp}`]);
    expect(secondReport.totals).toEqual({ singles: 3, doubles: 0, adas: 0, confs: 0 });
    expect(secondReport.startDate).toBe('2026-10-30');
    expect(secondReport.nights).toBe(10);

    const firstReport = await (await api(request).get(`/contracts/${first.id}/reservation-report`)).json() as Report;
    expect(firstReport.hotels.map((h) => h.hotelName)).toEqual([`E2E Seaside ${stamp}`]);
    expect(firstReport.totals).toEqual({ singles: 4, doubles: 2, adas: 0, confs: 0 });
  });

  test('API keeps the confirmation and PO numbers, and only the confirmation number reaches the report', async ({ request }) => {
    const dr = await createDisasterResponse(request);
    const hotelId = await createHotel(request, `E2E Numbers ${stamp}`);
    const contract = await createContract(request, dr.id, hotelId, 2, 0, '2026-11-01', '2026-11-06', { confirmationNumber: 'CONF-E2E', directBillPoNumber: 'PO-E2E' });

    const saved = await (await api(request).get(`/contracts/${contract.id}`)).json() as { confirmationNumber: string; directBillPoNumber: string };
    expect(saved).toMatchObject({ confirmationNumber: 'CONF-E2E', directBillPoNumber: 'PO-E2E' });

    const report = await (await api(request).get(`/contracts/${contract.id}/reservation-report`)).text();
    expect(report).toContain('CONF-E2E');
    expect(report).not.toContain('PO-E2E');
  });

  test('API: unknown contract is 404, and email is rejected for viewers and for an empty file (nothing is sent)', async ({ request }) => {
    const { first } = await seedDrWithTwoContracts(request);

    expect((await api(request).get('/contracts/99999999/reservation-report')).status()).toBe(404);
    expect((await api(request, 'Viewer').get(`/contracts/${first.id}/reservation-report`)).status()).toBe(200);

    const headers = await authHeaders(request, 'Viewer');
    const viewerEmail = await request.post(`${API_URL}/contracts/${first.id}/reservation-report/email`, {
      headers, multipart: { file: { name: 'r.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') } },
    });
    expect(viewerEmail.status()).toBe(403);

    const emptyEmail = await request.post(`${API_URL}/contracts/${first.id}/reservation-report/email`, {
      headers: await authHeaders(request, 'Admin'),
      multipart: { file: { name: 'r.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) } },
    });
    expect(emptyEmail.status()).toBe(400);
  });

  test('the contract dialog opens the report for that contract only, and Download saves a PDF', async ({ page, request }) => {
    const { first } = await seedDrWithTwoContracts(request);
    await actAs(page, 'Admin');
    await openContractsShowingAllAvailabilities(page);

    await page.getByRole('button', { name: `Edit contract ${first.contractId}-${first.version}` }).click();
    const contractDialog = page.getByRole('dialog').first();
    // The button sits at the left edge of the footer, before Cancel/Save on the right.
    const reportButton = contractDialog.getByRole('button', { name: 'Reservation Report' });
    const dialogBox = (await contractDialog.boundingBox())!;
    const reportBox = (await reportButton.boundingBox())!;
    const cancelBox = (await contractDialog.getByRole('button', { name: 'Cancel' }).boundingBox())!;
    expect(reportBox.x - dialogBox.x).toBeLessThan(60);
    expect(reportBox.x + reportBox.width).toBeLessThan(cancelBox.x);
    await reportButton.click();

    const report = page.getByRole('dialog', { name: /Reservation Report/ });
    await expect(report).toBeVisible();
    const table = report.getByRole('table', { name: 'Reservation report' });
    await expect(table).toContainText(`E2E Seaside ${stamp}`);
    await expect(table).not.toContainText(`E2E Bayview ${stamp}`); // the other contract's hotel is not part of this report
    await expect(report.getByRole('button', { name: 'Email' })).toBeVisible();
    await expect(report.getByRole('button', { name: 'Attach to Contract' })).toBeVisible();

    const download = page.waitForEvent('download');
    await report.getByRole('button', { name: 'Download' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^DR_.+_\d{8}_\d{6}\.pdf$/);
    // The title bar uses the site's theme color: Test is blue (#0F6CBD), never the Production red.
    const pdf = readFileSync((await file.path())!, 'latin1');
    expect(pdf).toContain('0.06 0.42 0.74 rg');
    expect(pdf).not.toContain('0.93 0.11 0.18 rg');
    await expect(report.getByText(/Report downloaded with file name/)).toBeVisible();
  });

  test('the staff request VCN shows on the contracts grid and beside the request id on the report', async ({ page, request }) => {
    const { dr, first, second } = await seedDrWithTwoContracts(request);
    const vcn = `${900 + (stamp % 99)}-${String(stamp % 10000).padStart(4, '0')}`;
    const requestId = await attachStaffRequest(request, dr.id, first, vcn);

    const report = await (await api(request).get(`/contracts/${first.id}/reservation-report`)).json() as Report & { requestIds: string[] };
    expect(report.requestIds).toEqual([`${requestId}:${vcn}`]);

    await actAs(page, 'Admin');
    await openContractsShowingAllAvailabilities(page);
    const header = page.getByRole('columnheader', { name: /VCN Number/ });
    await expect(header).toBeVisible();
    const columnIndex = await header.evaluate((el) => Array.from(el.parentElement!.children).indexOf(el));
    const cellOf = (c: Created) => page.getByRole('button', { name: `Edit contract ${c.contractId}-${c.version}` }).locator('xpath=ancestor::tr[1]').locator('td').nth(columnIndex);
    await expect(cellOf(first)).toHaveText(vcn);
    await expect(cellOf(second)).toHaveText('—');

    // The column can be hidden and shown again through the Columns dropdown (grid standard).
    const columns = page.locator('input[role="combobox"][value*="columns shown"]');
    const shown = await columns.textContent();
    await columns.click();
    await page.getByRole('menuitemcheckbox', { name: 'VCN Number' }).click();
    await expect(page.getByRole('columnheader', { name: /VCN Number/ })).toHaveCount(0);
    await page.getByRole('menuitemcheckbox', { name: 'VCN Number' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: /VCN Number/ })).toBeVisible();
    await expect(columns).toHaveText(shown!);
  });

  test('the contracts list starts on Active only, and Inactive contracts appear once the filter is widened', async ({ page, request }) => {
    const dr = await createDisasterResponse(request);
    const hotelId = await createHotel(request, `E2E Default ${stamp}`);
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const active = await createContract(request, dr.id, hotelId, 2, 0, day(-2), day(20));       // today falls inside the range
    const inactive = await createContract(request, dr.id, hotelId, 2, 0, day(40), day(60));     // starts in the future

    await actAs(page, 'Admin');
    await page.goto('/contracts');

    await expect(page.locator('input[role="combobox"][value="Active"]')).toBeVisible();
    await expect(page.getByRole('button', { name: `Edit contract ${active.contractId}-${active.version}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Edit contract ${inactive.contractId}-${inactive.version}` })).toHaveCount(0);

    await page.locator('input[role="combobox"][value="Active"]').click();
    await page.getByRole('menuitemcheckbox', { name: 'Inactive' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: `Edit contract ${inactive.contractId}-${inactive.version}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Edit contract ${active.contractId}-${active.version}` })).toBeVisible();
  });

  test('a Viewer can open and download the report but sees no Email or Attach', async ({ page, request }) => {
    const { first } = await seedDrWithTwoContracts(request);
    await actAs(page, 'Viewer');
    await openContractsShowingAllAvailabilities(page);

    await page.getByRole('button', { name: `View contract ${first.contractId}-${first.version}` }).click();
    await page.getByRole('dialog').first().getByRole('button', { name: 'Reservation Report' }).click();

    const report = page.getByRole('dialog', { name: /Reservation Report/ });
    await expect(report.getByRole('button', { name: 'Download' })).toBeEnabled();
    await expect(report.getByRole('button', { name: 'Email' })).toHaveCount(0);
    await expect(report.getByRole('button', { name: 'Attach to Contract' })).toHaveCount(0);
  });
});
