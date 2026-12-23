import { describe, expect, it } from 'vitest'
import type { Client, DisasterResponse, Hotel } from '../api/types'
import { clientToFormValues } from './clients/ClientFormDialog'
import { disasterResponseToFormValues } from './disaster-responses/DisasterResponseFormDialog'
import { hotelToFormValues } from './hotels/HotelFormDialog'

// Editing sends back the row version that was read, so the API can refuse a save over someone else's change.
describe('row versions travel with the edit form', () => {
  it('for a client', () => {
    expect(clientToFormValues({ id: 1, disasterResponseId: 2, firstName: 'A', lastName: 'B', rowVersion: 'AAAAAAAAB9E=' } as Client).rowVersion).toBe('AAAAAAAAB9E=')
  })

  it('for a hotel', () => {
    expect(hotelToFormValues({ id: 1, name: 'Inn', rowVersion: 'AAAAAAAAB9E=' } as Hotel).rowVersion).toBe('AAAAAAAAB9E=')
  })

  it('for a disaster response', () => {
    expect(disasterResponseToFormValues({ id: 1, name: 'DR', drNumber: 1, fiscalYear: 2026, status: 'Open', rowVersion: 'AAAAAAAAB9E=' } as DisasterResponse).rowVersion).toBe('AAAAAAAAB9E=')
  })

  it('is absent for a record from an older API, which the server still accepts', () => {
    expect(hotelToFormValues({ id: 1, name: 'Inn' } as Hotel).rowVersion).toBeUndefined()
  })
})
