import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

interface DisasterResponseRow { id: number; name: string; status: string }
interface ContractRow {
  id: number; contractId: number; version: number; status: string; disasterResponseId: number; hotelId: number; hotelName: string;
  singleRoomCount: number; doubleRoomCount: number; adaRoomCount: number; endDate: string;
}
interface ClientRow { id: number; checkOutDate: string | null }
interface RequestRow {
  clientId: number | null; contractId: number | null;
  disasterResponseId: number; hotelId: number | null; status: string; actionType: string;
  numberSingleRoomsAssigned: number; numberDoubleRoomsAssigned: number; numberAdaRoomsAssigned: number;
}

// Reads the existing data only, so it leaves nothing behind.
test('Disaster Response Hotels tab shows available rooms by room type', async ({ page, request }) => {
  const get = async <T>(path: string) => await (await api(request).get(path)).json() as T;
  const responses = await get<DisasterResponseRow[]>('/disaster-responses');
  const contracts = (await get<ContractRow[]>('/contracts')).filter((c) => c.status !== 'Voided');
  const requests = await get<RequestRow[]>('/lodging-requests');
  const clients = await get<ClientRow[]>('/clients');
  const today = new Date().toLocaleDateString('en-CA');

  const dr = responses.find((d) => d.status === 'Open' && contracts.some((c) => c.disasterResponseId === d.id));
  expect(dr, 'seed data should contain an open Disaster Response with a contract').toBeTruthy();
  const mine = contracts.filter((c) => c.disasterResponseId === dr!.id);
  const current = mine.filter((c) => !mine.some((other) => other.contractId === c.contractId && other.version > c.version));
  const { hotelId, hotelName } = current[0];
  const running = current.filter((c) => c.endDate >= today);
  const ended = new Set(current.filter((c) => c.endDate < today).map((c) => c.contractId));
  const checkedOut = (r: RequestRow) => (clients.find((c) => c.id === r.clientId)?.checkOutDate ?? today) < today;
  const taking = requests.filter((r) => r.disasterResponseId === dr!.id && r.hotelId === hotelId
    && !checkedOut(r) && !mine.some((c) => c.id === r.contractId && ended.has(c.contractId))
    && r.status !== 'Cancelled' && r.actionType !== 'Extension' && r.actionType !== 'Cancellation');
  const available = (contracted: (c: ContractRow) => number, assigned: (r: RequestRow) => number) => String(
    running.filter((c) => c.hotelId === hotelId).reduce((total, c) => total + contracted(c), 0)
    - taking.reduce((total, r) => total + assigned(r), 0));

  await actAs(page, 'Admin');
  await page.goto('/disaster-responses');
  await page.getByRole('button', { name: `Edit ${dr!.name}`, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: /^Hotels/ }).click();

  for (const header of ['Name', 'City', 'State', 'Available Single Rooms', 'Available Double Rooms', 'Available ADA Rooms']) {
    await expect(dialog.getByRole('columnheader', { name: new RegExp(header) })).toBeVisible();
  }
  const row = dialog.getByRole('row').filter({ has: page.getByRole('button', { name: `Go to hotel ${hotelName}`, exact: true }) });
  const cells = row.getByRole('cell');
  await expect(cells.nth(4)).toHaveText(available((c) => c.singleRoomCount, (r) => r.numberSingleRoomsAssigned));
  await expect(cells.nth(5)).toHaveText(available((c) => c.doubleRoomCount, (r) => r.numberDoubleRoomsAssigned));
  await expect(cells.nth(6)).toHaveText(available((c) => c.adaRoomCount, (r) => r.numberAdaRoomsAssigned));
  await dialog.screenshot({ path: 'test-results/disaster-response-hotels.png' });
});
