import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

/**
 * A contract from creation to the Home figures, against real SQL Server. The in-memory unit tests cannot prove two things this does:
 * a stale save is refused (SQL Server generates the row versions) and the Home counts translate to SQL.
 */

interface ContractRow { id: number; contractId: number; version: number; hotelId: number; availability: string; status: string; rowVersion: string; lodgingRequestCount: number }
interface HotelRow { id: number; name: string; rowVersion: string }
interface Figures { activeContracts: number; inactiveContracts: number; activeStaffRooms: number; inactiveStaffRooms: number; hotels: number; activeDisasterOperations: number }

const stamp = Date.now();
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const hotelBody = (name: string) => ({
  name, addressLine1: '1 Main St', addressLine2: null, city: 'Tampa', stateCode: 'FL', zipCode: '33602',
  contactName: null, contactPhone: null, contactEmail: null, arePetsAllowed: false, notes: null,
  defaultSingleRoomCount: 0, defaultDoubleRoomCount: 0, defaultAdaRoomCount: 0, defaultConferenceRoomCount: 0,
  defaultPaymentMethod: null, defaultCancellationPolicy: null,
});

const contractBody = (drId: number, hotelId: number, start: string, end: string) => ({
  disasterResponseId: drId, hotelId, reservationType: 'Client', startDate: start, endDate: end,
  singleRoomCount: 4, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0,
  singleRoomRate: 99, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0,
  cancellationPolicy: 'Hours48', paymentMethod: 'DirectBill', cardLastFour: null, cardFundedAmount: null,
  dailyPetFee: 0, oneTimePetFee: 0, dailyParkingFee: 0, arePetsAllowed: false, dailyTaxRate: 0, notes: null,
});

async function figures(request: APIRequestContext): Promise<Figures> {
  const response = await api(request).get('/home/figures');
  expect(response.status()).toBe(200);
  return response.json();
}

async function createDisasterResponse(request: APIRequestContext): Promise<{ id: number }> {
  let response;
  for (let attempt = 0; attempt < 5; attempt++) {
    response = await api(request).post('/disaster-responses', {
      name: `E2E Lifecycle ${stamp}`, drNumber: 1000 + Math.floor(Math.random() * 8000), fiscalYear: 26, status: 'Open',
    });
    if (response.status() !== 409) break;
  }
  expect(response!.status(), await response!.text()).toBe(201);
  return response!.json();
}

test.describe('Contract lifecycle', () => {
  test('a contract appears in the grid and the Home figures, and a stale save is refused', async ({ page, request }) => {
    const before = await figures(request);
    const dr = await createDisasterResponse(request);
    const hotelResponse = await api(request).post('/hotels', hotelBody(`E2E Lifecycle ${stamp}`));
    expect(hotelResponse.status()).toBe(201);
    const hotel = await hotelResponse.json() as HotelRow;

    // Create: a draft contract covering today is Active.
    const created = await api(request).post('/contracts', contractBody(dr.id, hotel.id, day(-1), day(3)));
    expect(created.status(), await created.text()).toBe(201);
    const contract = await created.json() as ContractRow;
    expect(contract.availability).toBe('Active');
    expect(contract.status).toBe('Draft');
    expect(contract.rowVersion).toBeTruthy();

    // A staff request attached to it adds its rooms to the Active staff rooms on Home.
    const staff = await api(request).post('/lodging-requests', {
      disasterResponseId: dr.id, clientId: null, requestorEmail: 'e2e@example.org', requestDate: day(0), notes: null,
      hotelId: hotel.id, numberOfPeople: 0, needsAdaRoom: false, lengthOfStayDays: 3,
      staffRequestNumber: `E2E-${stamp}`, staffRoomsNeeded: 2, staffAdaRoomsNeeded: 1,
    });
    expect(staff.status(), await staff.text()).toBe(201);
    const attach = await api(request).put(`/contracts/${contract.id}/lodging-requests`, { lodgingRequestIds: [(await staff.json()).id] });
    expect(attach.status(), await attach.text()).toBe(200);

    const after = await figures(request);
    expect(after.activeContracts).toBe(before.activeContracts + 1);
    expect(after.activeStaffRooms).toBe(before.activeStaffRooms + 3);
    expect(after.hotels).toBe(before.hotels + 1);
    expect(after.activeDisasterOperations).toBe(before.activeDisasterOperations + 1);

    // Two people edit the contract from the same version: the first save wins, the second is told someone else changed it.
    const body = contractBody(dr.id, hotel.id, day(-1), day(3));
    const first = await api(request).put(`/contracts/${contract.id}`, { ...body, notes: 'first edit', rowVersion: contract.rowVersion });
    expect(first.status(), await first.text()).toBe(200);
    const stale = await api(request).put(`/contracts/${contract.id}`, { ...body, notes: 'second edit', rowVersion: contract.rowVersion });
    expect(stale.status()).toBe(409);
    expect(await stale.text()).toContain('Someone else changed this record');

    // The same protection on a hotel.
    const hotelFirst = await api(request).put(`/hotels/${hotel.id}`, { ...hotelBody(hotel.name), notes: 'first', rowVersion: hotel.rowVersion });
    expect(hotelFirst.status(), await hotelFirst.text()).toBe(200);
    const hotelStale = await api(request).put(`/hotels/${hotel.id}`, { ...hotelBody(hotel.name), notes: 'second', rowVersion: hotel.rowVersion });
    expect(hotelStale.status()).toBe(409);

    // The grid shows it (Active is the default availability filter).
    await actAs(page, 'Admin');
    await page.goto('/contracts');
    await expect(page.getByRole('button', { name: `Edit contract ${contract.contractId}-${contract.version}` })).toBeVisible();
  });

  test('a list that has not changed answers 304 to its own ETag', async ({ request }) => {
    const headers = await authHeaders(request, 'Admin');
    const first = await request.get(`${API_URL}/hotels`, { headers });
    const etag = first.headers()['etag'];
    expect(etag).toBeTruthy();

    const again = await request.get(`${API_URL}/hotels`, { headers: { ...headers, 'If-None-Match': etag } });
    expect(again.status()).toBe(304);
  });
});
