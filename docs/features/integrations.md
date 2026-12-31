# Integrations

Read-only endpoints for another application's **server**. The Disaster Inventory Management System (DIMS) uses them to offer a
Disaster Response's hotels in its drop-downs.

| Route | Answer |
|---|---|
| `GET /api/integrations/status` | 204 when the key is accepted |
| `GET /api/integrations/hotels?drNumber=466-22` | `drNumber`, `drFound` and `hotels` (id, name, street, city, state, ZIP, phone) |

A hotel is listed when the DR has a contract with it that is not voided, or a lodging request at it that is not cancelled.
Deleted hotels, contracts and requests are left out. Rates, contracts, guests and notes are never sent.

## Who may call

The caller sends a shared key in the `X-Api-Key` header. The key is the `LodgingApi--Key` secret in Key Vault (set with
`scripts/Set-AppSecrets.ps1`), or the `LodgingApi:Key` user secret locally, and DIMS holds the same value under the same name. It must
be at least 32 characters. With no key set, every call is refused with 401. The key opens only these routes, and a signed-in user
cannot call them. Refused calls are in the security log.

The call is server to server, so no CORS origin has to be added for DIMS.
