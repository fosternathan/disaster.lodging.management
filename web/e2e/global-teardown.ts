import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { API_URL, authHeaders } from './helpers';

/**
 * Runs once after every e2e test, including after failures. The tests create hotels, contracts, lodging requests and
 * disaster responses named or addressed with "E2E" (see the specs). Each record the run created is removed with the app's own
 * delete, which hides it (nothing is erased, and an admin can restore it from Deleted Items).
 *
 * Disaster responses have no hide action, and the API only deletes one with nothing attached, so the test disaster responses
 * are left in place and listed in the output for review.
 */

/* eslint-disable no-console -- the cleanup summary is this script's output */
const TEST_NAME_PREFIX = 'E2E ';
const TEST_EMAIL_DOMAIN = '@e2e.example.org';

interface Named {
  id: number;
}

async function list<T>(api: APIRequestContext, headers: Record<string, string>, path: string): Promise<T[]> {
  const response = await api.get(`${API_URL}${path}`, { headers });
  if (!response.ok()) throw new Error(`GET ${path} failed: ${response.status()}`);
  return (await response.json()) as T[];
}

async function hide(api: APIRequestContext, headers: Record<string, string>, path: string): Promise<boolean> {
  const response = await api.delete(`${API_URL}${path}`, { headers });
  return response.ok();
}

export default async function globalTeardown() {
  const api = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
  try {
    const headers = await authHeaders(api, 'Admin');
    const hidden: string[] = [];
    const failed: string[] = [];

    const hotels = await list<Named & { name: string }>(api, headers, '/hotels');
    const testHotels = hotels.filter((h) => h.name.startsWith(TEST_NAME_PREFIX));
    for (const hotel of testHotels) (await hide(api, headers, `/hotels/${hotel.id}`) ? hidden : failed).push(`hotel ${hotel.id}`);

    // Contracts are hidden before the lodging requests that point at them, so nothing is left pointing at a hidden record.
    const contracts = await list<Named & { hotelName: string | null }>(api, headers, '/contracts');
    for (const contract of contracts.filter((c) => (c.hotelName ?? '').startsWith(TEST_NAME_PREFIX))) {
      (await hide(api, headers, `/contracts/${contract.id}`) ? hidden : failed).push(`contract ${contract.id}`);
    }

    const requests = await list<Named & { disasterResponseName: string | null; requestorEmail: string }>(api, headers, '/lodging-requests');
    for (const request of requests.filter((r) => (r.disasterResponseName ?? '').startsWith(TEST_NAME_PREFIX) || r.requestorEmail.endsWith(TEST_EMAIL_DOMAIN))) {
      (await hide(api, headers, `/lodging-requests/${request.id}`) ? hidden : failed).push(`lodging request ${request.id}`);
    }

    const disasterResponses = await list<Named & { name: string }>(api, headers, '/disaster-responses');
    const leftover = disasterResponses.filter((d) => d.name.startsWith(TEST_NAME_PREFIX));

    console.log(`E2E cleanup: hid ${hidden.length} record(s).`);
    if (failed.length > 0) console.log(`E2E cleanup: could not hide ${failed.join(', ')}.`);
    if (leftover.length > 0) console.log(`E2E cleanup: ${leftover.length} test disaster response(s) left in place (no hide action): ${leftover.map((d) => d.name).join('; ')}`);
  } finally {
    await api.dispose();
  }
}
