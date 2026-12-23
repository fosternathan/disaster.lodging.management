import { describe, expect, it } from 'vitest'
import { canAttachRequestToContract } from './lodgingRequestEligibility'

describe('canAttachRequestToContract', () => {
  it('keeps client requests off a staff contract but allows staff requests', () => {
    expect(canAttachRequestToContract('Staff', { clientId: 12 })).toBe(false)
    expect(canAttachRequestToContract('Staff', { clientId: null })).toBe(true)
    expect(canAttachRequestToContract('Staff', { clientId: undefined })).toBe(true)
  })

  it('does not restrict the other contract types', () => {
    for (const type of ['Client', 'Ftap', 'Oc'] as const) {
      expect(canAttachRequestToContract(type, { clientId: 12 })).toBe(true)
    }
  })
})
