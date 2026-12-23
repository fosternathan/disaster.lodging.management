import { describe, expect, it } from 'vitest'
import { formatDisasterResponse, CONTRACT_STATUS_LABELS, LODGING_REQUEST_ACTION_TYPE_LABELS } from '../api/labels'
import { haversineMiles } from './distance'

describe('lodging operations shared behavior', () => {
  it('formats disaster response identifiers and names consistently', () => {
    expect(formatDisasterResponse({ drNumber: 143, fiscalYear: 26, name: 'North Coast' }))
      .toBe('143-26 North Coast')
  })

  it('provides readable labels for contract and lodging request states', () => {
    expect(CONTRACT_STATUS_LABELS.Executed).toBe('Executed')
    expect(LODGING_REQUEST_ACTION_TYPE_LABELS.RoomHotelMove).toBe('Room/Hotel Move')
  })

  it('returns zero for the same hotel coordinates and a plausible distance for known locations', () => {
    expect(haversineMiles(40.7128, -74.006, 40.7128, -74.006)).toBe(0)
    expect(haversineMiles(40.7128, -74.006, 42.3601, -71.0589)).toBeGreaterThan(180)
    expect(haversineMiles(40.7128, -74.006, 42.3601, -71.0589)).toBeLessThan(200)
  })
})
